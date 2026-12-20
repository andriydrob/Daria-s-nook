// Local development server: `npm run dev:server` (http://localhost:5080, Vite proxies /api here).
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { openDb } from './db/local.js'
import { config } from './env.js'

const app = createApp({ ...config, db: await openDb(config.databaseUrl), externalApis: true })

serve({ fetch: app.fetch, port: 5080 }, ({ port }) => console.log(`API ready on http://localhost:${port}/api`))
