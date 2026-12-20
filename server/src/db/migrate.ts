// Applies pending SQL migrations from ./drizzle: `npm run db:migrate -w server`.
// Use the direct/session connection string (port 5432) for migrations, not the transaction pooler.
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { migrationsFolder } from './local.js'
import postgres from 'postgres'

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL
if (!url) throw new Error('Set DIRECT_URL or DATABASE_URL in .env')

const client = postgres(url, { max: 1 })
await migrate(drizzle(client), { migrationsFolder })
await client.end()
console.log('Migrations applied')
