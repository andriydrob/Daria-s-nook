import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.js'

/** Any Drizzle Postgres database with our schema: postgres-js in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

export function createDb(url: string): Db {
  // prepare: false is required by Supabase's transaction pooler (port 6543), which serverless functions use.
  // max is small because every warm function instance holds its own pool.
  // The timeouts drop idle connections before the pooler or the network silently does: a query on such a dead
  // socket would otherwise hang (seen after a function sleeps between requests, or a laptop wakes up).
  const client = postgres(url, { prepare: false, max: 5, idle_timeout: 20, connect_timeout: 10, max_lifetime: 60 * 5 })
  return drizzle(client, { schema })
}
