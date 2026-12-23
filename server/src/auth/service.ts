import { and, count, eq, gt, isNull, or } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { loginAttempts, refreshTokens, users, type User } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import type { LoginInput, RegisterInput } from '../shared/schemas.js'
import type { Me } from '../shared/types.js'
import { hashPassword, verifyPassword } from './passwords.js'
import { generateRefreshToken, hashToken, REFRESH_TOKEN_TTL_MS } from './tokens.js'

export const MAX_FAILED_LOGINS = 5
const FAILED_LOGIN_WINDOW_MS = 15 * 60 * 1000

/** The only place a DB user becomes an API object: explicit fields, so password_hash can't leak by accident. */
/** `pendingRequests`: follow requests waiting for approval (only private profiles get them). */
export const toMe = (u: User, pendingRequests = 0): Me => ({
  id: u.id,
  email: u.email,
  username: u.username,
  displayName: u.displayName,
  bio: u.bio,
  avatarUrl: u.avatarUrl,
  createdAt: u.createdAt.toISOString(),
  settings: {
    yearlyGoal: u.yearlyGoal,
    hideSpoilers: u.hideSpoilers,
    isPrivate: u.isPrivate,
    language: u.language === 'en' ? 'en' : 'uk',
    timeZone: u.timeZone,
    reminderHour: u.reminderHour,
    notifyFriends: u.notifyFriends,
    notifyRecommendations: u.notifyRecommendations,
    appearance: u.appearance,
  },
  pendingRequests,
})

const isUniqueViolation = (err: unknown): boolean => {
  if (typeof err !== 'object' || err === null) return false
  // postgres error code 23505; Drizzle wraps driver errors, so also look at .cause
  return ('code' in err && err.code === '23505') || ('cause' in err && isUniqueViolation(err.cause))
}

export async function register(db: Db, input: RegisterInput): Promise<User> {
  const taken = await db
    .select({ email: users.email, username: users.username })
    .from(users)
    .where(or(eq(users.email, input.email), eq(users.username, input.username)))

  const fields: Record<string, string> = {}
  if (taken.some((u) => u.email === input.email)) fields.email = 'Цей email уже зареєстрований'
  if (taken.some((u) => u.username === input.username)) fields.username = 'Це ім’я вже зайняте, спробуй інше'
  if (taken.length) throw new ApiError(409, 'already_exists', 'Такий акаунт уже є', fields)

  try {
    const [user] = await db
      .insert(users)
      .values({ ...input, passwordHash: await hashPassword(input.password) })
      .returning()
    return user!
  } catch (err) {
    // Two sign-ups with the same email at the same moment: the unique index is the final guard
    if (isUniqueViolation(err)) throw new ApiError(409, 'already_exists', 'Такий акаунт уже є')
    throw err
  }
}

// Verifying against a fixed hash when the email is unknown makes both failures take the same time,
// so response timing doesn't reveal which emails are registered.
let dummyHash: Promise<string> | undefined
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'))

export async function login(db: Db, input: LoginInput, ip: string): Promise<User> {
  const key = `${ip}|${input.email}`
  const since = new Date(Date.now() - FAILED_LOGIN_WINDOW_MS)
  const [{ value: failures } = { value: 0 }] = await db
    .select({ value: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.key, key), gt(loginAttempts.createdAt, since)))

  if (failures >= MAX_FAILED_LOGINS) {
    throw new ApiError(429, 'too_many_attempts', 'Забагато спроб входу. Зроби паузу на 15 хвилин і спробуй знову')
  }

  const [user] = await db.select().from(users).where(eq(users.email, input.email))
  const valid = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password)

  if (!user || !valid) {
    await db.insert(loginAttempts).values({ key })
    // Same message for both cases: don't tell an attacker whether the email exists
    throw new ApiError(401, 'invalid_credentials', 'Невірний email або пароль')
  }

  await db.delete(loginAttempts).where(eq(loginAttempts.key, key))
  return user
}

/** Creates a refresh token row and returns the raw token (only its hash is stored). */
export async function createSession(db: Db, userId: string): Promise<string> {
  return (await insertToken(db, userId)).token
}

async function insertToken(db: Db, userId: string) {
  const token = generateRefreshToken()
  const [row] = await db
    .insert(refreshTokens)
    .values({ userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS) })
    .returning({ id: refreshTokens.id })
  return { token, id: row!.id }
}

/**
 * Rotation: every refresh revokes the used token and issues a new one.
 * If a revoked token comes back after its successor was used, it was stolen, so all sessions of that user are revoked.
 * If the successor was never used, the answer with it got lost (a phone suspending the app mid-request is common):
 * the old token is accepted once more and the unused successor is dropped.
 */
export async function rotateSession(db: Db, token: string): Promise<{ user: User; token: string }> {
  const unauthorized = new ApiError(401, 'invalid_session', 'Сесія завершилась, увійди знову')
  const tokenHash = hashToken(token)

  // Two passes at most: if a parallel request rotates this token between our read and our write, read it again
  for (let attempt = 0; attempt < 2; attempt++) {
    const [row] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash))
    if (!row || row.expiresAt <= new Date()) throw unauthorized

    if (row.revokedAt) {
      // Revoke the successor only if it's still unused; the isNull conditions make this atomic.
      // No successor at all (logged out, or a dropped successor) counts as a copied token too.
      const lostSuccessor = row.replacedById
        ? await db
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(and(eq(refreshTokens.id, row.replacedById), isNull(refreshTokens.revokedAt)))
            .returning({ id: refreshTokens.id })
        : []
      if (!lostSuccessor.length) {
        await revokeAllSessions(db, row.userId) // the successor was already used: this token was copied
        throw unauthorized
      }
    }

    const next = await insertToken(db, row.userId)
    // Revoked and linked to its successor in one write, so no other request ever sees "revoked, no successor yet"
    const rotated = await db
      .update(refreshTokens)
      .set({ revokedAt: row.revokedAt ?? new Date(), replacedById: next.id })
      .where(and(eq(refreshTokens.id, row.id), row.revokedAt ? eq(refreshTokens.replacedById, row.replacedById!) : isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id })
    if (!rotated.length) {
      await db.delete(refreshTokens).where(eq(refreshTokens.id, next.id))
      continue
    }

    const [user] = await db.select().from(users).where(eq(users.id, row.userId))
    if (!user) throw unauthorized
    return { user, token: next.token }
  }
  throw unauthorized
}

export async function revokeSession(db: Db, token: string) {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.tokenHash, hashToken(token)), isNull(refreshTokens.revokedAt)))
}

export async function revokeAllSessions(db: Db, userId: string) {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
}
