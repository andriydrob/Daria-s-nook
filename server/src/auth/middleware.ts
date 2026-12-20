import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { AppEnv } from '../app.js'
import { ApiError } from '../lib/errors.js'
import { verifyAccessToken } from './tokens.js'

/**
 * Runs on every request: if "Authorization: Bearer <jwt>" is present, it must be valid, and its user id goes to c.var.userId.
 * Requests without a token continue as anonymous (public pages like /u/:username work for everyone).
 */
export const authenticate = (jwtSecret: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const header = c.req.header('Authorization')
    if (header?.startsWith('Bearer ')) {
      const userId = await verifyAccessToken(header.slice(7), jwtSecret)
      // 401 makes the client refresh the access token and retry once
      if (!userId) throw new ApiError(401, 'unauthorized', 'Потрібно увійти')
      c.set('userId', userId)
    }
    await next()
  })

/** For routes that need a signed-in user: returns their id or stops the request with 401. */
export function authUserId(c: Context<AppEnv>): string {
  const userId = c.get('userId')
  if (!userId) throw new ApiError(401, 'unauthorized', 'Потрібно увійти')
  return userId
}
