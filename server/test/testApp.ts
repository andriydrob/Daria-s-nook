import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { createApp } from '../src/app.js'
import type { Db } from '../src/db/client.js'
import * as schema from '../src/db/schema.js'

/** Fresh app on an in-memory Postgres (PGlite) with the real migrations applied. No Docker, no Supabase needed. */
export async function createTestApp(overrides: Partial<Parameters<typeof createApp>[0]> = {}) {
  const db = drizzle(new PGlite(), { schema })
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
  const app = createApp({ db: db as Db, jwtSecret: 'test-secret-that-is-at-least-32-chars-long', secureCookies: false, storage: null, externalApis: false, googleBooksKey: null, push: null, cronSecret: null, ...overrides })
  return { app, db }
}

export const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
})

/** "nook_rt=abc; Path=..." → "nook_rt=abc", ready to send back as a Cookie header. */
export const refreshCookie = (res: Response) => res.headers.get('set-cookie')?.split(';')[0] ?? ''

/** Registers a user through the API and returns ready-to-use auth headers. */
export async function signUp(app: ReturnType<typeof createApp>, username: string) {
  const res = await app.request(
    '/api/auth/register',
    json({ email: `${username}@example.com`, username, displayName: username, password: 'cozy-reading-42' }),
  )
  const { accessToken, user } = (await res.json()) as { accessToken: string; user: { id: string } }
  return { userId: user.id, auth: { Authorization: `Bearer ${accessToken}` } }
}
