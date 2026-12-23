import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { authenticate } from './auth/middleware.js'
import { authRoutes } from './auth/routes.js'
import { bookRoutes } from './books/routes.js'
import type { Db } from './db/client.js'
import { feedRoutes } from './feed/routes.js'
import { ApiError, errorResponse } from './lib/errors.js'
import { messageRoutes } from './messages/routes.js'
import { moderationRoutes } from './moderation/routes.js'
import { postRoutes } from './posts/routes.js'
import { reviewRoutes } from './reviews/routes.js'
import { pushRoutes } from './push/routes.js'
import type { PushConfig } from './push/send.js'
import { readingRoutes } from './reading/routes.js'
import { shelfRoutes } from './shelf/routes.js'
import type { StorageConfig } from './uploads/storage.js'
import { uploadRoutes } from './uploads/routes.js'
import { userRoutes } from './users/routes.js'

export type AppConfig = {
  db: Db
  jwtSecret: string
  secureCookies: boolean
  storage: StorageConfig | null // Supabase Storage; null = photo uploads disabled
  externalApis: boolean // Open Library / Google Books / Gutendex calls; off in tests
  googleBooksKey: string | null
  push: PushConfig | null // Web Push (VAPID keys); null = notifications disabled
  cronSecret: string | null // shared secret of the hourly scheduler
}

/** Values that middleware puts on the request context (c.var). */
export type AppEnv = { Variables: { userId: string | undefined } }

/**
 * Builds the whole API. Dependencies come in as arguments, so tests pass an in-memory database
 * and the same app runs locally (Node server) and on Vercel (serverless function).
 * No CORS middleware: the client calls the API on its own origin (Vite proxy in dev, Vercel rewrite in prod).
 */
export function createApp(config: AppConfig) {
  return new Hono<AppEnv>()
    .basePath('/api')
    .use(secureHeaders())
    .use(bodyLimit({ maxSize: 64 * 1024, onError: () => { throw new ApiError(413, 'too_large', 'Запит завеликий') } }))
    .use(authenticate(config.jwtSecret))
    .get('/health', (c) => c.json({ status: 'ok' }))
    .route('/auth', authRoutes(config))
    .route('/books', bookRoutes(config))
    .route('/', reviewRoutes(config)) // /books/:id/reviews, /reviews/:id/like
    .route('/shelf', shelfRoutes(config))
    .route('/reading', readingRoutes(config))
    .route('/', userRoutes(config)) // /me, /users/:username/...
    .route('/', moderationRoutes(config)) // /me/blocks, /users/:username/block, /reports
    .route('/feed', feedRoutes(config))
    .route('/posts', postRoutes(config))
    .route('/messages', messageRoutes(config))
    .route('/uploads', uploadRoutes(config))
    .route('/push', pushRoutes(config))
    .notFound(() => { throw new ApiError(404, 'not_found', 'Не знайдено') })
    .onError((err, c) => errorResponse(c, err))
}
