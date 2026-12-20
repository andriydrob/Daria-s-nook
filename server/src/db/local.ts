import { fileURLToPath } from 'node:url'
import type { Db } from './client.js'
import { createDb } from './client.js'
import * as schema from './schema.js'

export const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url))

/**
 * Database for local scripts and the dev server: Supabase when DATABASE_URL is set,
 * otherwise an embedded Postgres (PGlite) stored in server/.pglite, so the app runs with zero setup.
 * shortcut: PGlite allows one process at a time; stop the dev server before running import scripts.
 */
export async function openDb(databaseUrl: string | undefined): Promise<Db> {
  if (databaseUrl) return createDb(databaseUrl)

  // Imported lazily: PGlite is a dev dependency and must never load on Vercel
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle } = await import('drizzle-orm/pglite')
  const { migrate } = await import('drizzle-orm/pglite/migrator')
  const db = drizzle(new PGlite(fileURLToPath(new URL('../../.pglite', import.meta.url))), { schema })
  await migrate(db, { migrationsFolder })
  console.log('Using local PGlite database (set DATABASE_URL in .env to use Supabase)')
  return db as Db
}
