import { z } from 'zod'

const isProduction = process.env.NODE_ENV === 'production'

// Fail fast on startup with a clear message instead of a confusing error on the first request.
const env = z
  .object({
    // Optional only in development: without it the dev server uses a local PGlite database (see db/local.ts)
    DATABASE_URL: isProduction ? z.url({ error: 'DATABASE_URL is missing' }) : z.url().optional(),
    JWT_SECRET: isProduction
      ? z.string().min(32, { error: 'JWT_SECRET must be at least 32 characters' })
      : z.string().min(32).default('dev-only-secret-never-use-in-production-0123456789'),
    // Both needed for photo uploads (Supabase Storage); without them uploads are disabled
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    // Optional: Google Books works without a key too, but with a small shared quota
    GOOGLE_BOOKS_API_KEY: z.string().min(1).optional(),
  })
  .parse(process.env)

export const config = {
  databaseUrl: env.DATABASE_URL,
  jwtSecret: env.JWT_SECRET,
  // Local dev runs over plain http, where browsers drop Secure cookies
  secureCookies: isProduction,
  storage:
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? { url: env.SUPABASE_URL.replace(/\/$/, ''), serviceKey: env.SUPABASE_SERVICE_ROLE_KEY }
      : null,
  googleBooksKey: env.GOOGLE_BOOKS_API_KEY ?? null,
}
