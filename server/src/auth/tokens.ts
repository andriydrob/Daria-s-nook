import { createHash, randomBytes } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'

export const ACCESS_TOKEN_TTL = '15m'
// Sliding: every refresh starts a new year, so a reader who opens the app now and then never has to sign in again
export const REFRESH_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000

const key = (secret: string) => new TextEncoder().encode(secret)

/** Short-lived JWT sent as "Authorization: Bearer". Kept only in memory on the client. */
export function signAccessToken(userId: string, secret: string) {
  return new SignJWT().setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(ACCESS_TOKEN_TTL).sign(key(secret))
}

/** Returns the user id, or null when the token is invalid or expired. */
export async function verifyAccessToken(token: string, secret: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'] })
    return payload.sub ?? null
  } catch {
    return null
  }
}

/** Refresh token: random opaque string (not a JWT) so it can be revoked by deleting/marking its DB row. */
export const generateRefreshToken = () => randomBytes(32).toString('base64url')

// SHA-256 is enough here (unlike passwords): the token is already 256 bits of randomness, nothing to brute-force.
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
