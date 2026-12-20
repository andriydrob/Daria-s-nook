// Vercel serverless function. vercel.json rewrites every /api/* request here; Hono routes it from there.
// Module scope runs once per warm instance, so the DB pool is reused between requests.
import { createApp } from '../server/src/app.js'
import { createDb } from '../server/src/db/client.js'
import { config } from '../server/src/env.js'

const app = createApp({ ...config, db: createDb(config.databaseUrl!), externalApis: true })

// Web-standard handler: Vercel's Node runtime calls fetch(Request) and sends back the Response
export default { fetch: app.fetch }
