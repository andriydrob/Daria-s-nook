import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { AppConfig, AppEnv } from '../app.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { eq } from 'drizzle-orm'
import { users } from '../db/schema.js'
import { changePasswordSchema, loginSchema, registerSchema } from '../shared/schemas.js'
import { countPendingRequests } from '../users/service.js'
import { authUserId } from './middleware.js'
import { hashPassword, verifyPassword } from './passwords.js'
import type { AuthResponse } from '../shared/types.js'
import { createSession, login, register, revokeAllSessions, revokeSession, rotateSession, toMe } from './service.js'
import { REFRESH_TOKEN_TTL_MS, signAccessToken } from './tokens.js'

const COOKIE = 'nook_rt'
// Cookie is sent only to auth endpoints, not with every API request
const COOKIE_PATH = '/api/auth'

export const clearRefreshCookie = (c: Context) => deleteCookie(c, COOKIE, { path: COOKIE_PATH })

// Vercel sets x-forwarded-for; the first entry is the real client IP
const clientIp = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local'

export function authRoutes({ db, jwtSecret, secureCookies }: AppConfig) {
  const startSession = async (c: Context<AppEnv>, user: Parameters<typeof toMe>[0], status: 200 | 201 = 200) => {
    const refreshToken = await createSession(db, user.id)
    return respondWithTokens(c, user, refreshToken, status)
  }

  const respondWithTokens = async (c: Context<AppEnv>, user: Parameters<typeof toMe>[0], refreshToken: string, status: 200 | 201 = 200) => {
    setCookie(c, COOKIE, refreshToken, {
      httpOnly: true, // JavaScript (and so XSS) can't read it
      secure: secureCookies,
      sameSite: 'Lax', // API is same-origin (Vercel /api), Lax also blocks cross-site POSTs (CSRF)
      path: COOKIE_PATH,
      maxAge: REFRESH_TOKEN_TTL_MS / 1000,
    })
    const body: AuthResponse = { accessToken: await signAccessToken(user.id, jwtSecret), user: toMe(user, await countPendingRequests(db, user.id)) }
    return c.json(body, status)
  }

  return new Hono<AppEnv>()
    .post('/register', async (c) => {
      const user = await register(db, await parseBody(c, registerSchema))
      return startSession(c, user, 201)
    })
    .post('/login', async (c) => {
      const user = await login(db, await parseBody(c, loginSchema), clientIp(c))
      return startSession(c, user)
    })
    .post('/refresh', async (c) => {
      const token = getCookie(c, COOKIE)
      if (!token) throw new ApiError(401, 'invalid_session', 'Сесія завершилась, увійди знову')
      try {
        const { user, token: next } = await rotateSession(db, token)
        return respondWithTokens(c, user, next)
      } catch (err) {
        // Only a rejected session ends the sign-in; a database hiccup (500) must not log the reader out
        if (err instanceof ApiError && err.status === 401) clearRefreshCookie(c)
        throw err
      }
    })
    // New password: every other device is signed out, this one gets a fresh session
    .post('/password', async (c) => {
      const [user] = await db.select().from(users).where(eq(users.id, authUserId(c)))
      if (!user) throw new ApiError(401, 'unauthorized', 'Потрібно увійти')
      const { currentPassword, newPassword } = await parseBody(c, changePasswordSchema)
      if (!(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new ApiError(403, 'wrong_password', 'Пароль не підходить', { currentPassword: 'Пароль не підходить' })
      }
      await db.update(users).set({ passwordHash: await hashPassword(newPassword) }).where(eq(users.id, user.id))
      await revokeAllSessions(db, user.id)
      return startSession(c, user)
    })
    .post('/logout', async (c) => {
      const token = getCookie(c, COOKIE)
      if (token) await revokeSession(db, token)
      clearRefreshCookie(c)
      return c.body(null, 204)
    })
}
