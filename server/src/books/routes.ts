import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { bookInputSchema } from '../shared/schemas.js'
import type { BookSummary } from '../shared/types.js'
import { searchOpenLibrary } from './openLibrary.js'
import { createUserBook, ensureDescription, getBookDetails, resolveBook, searchLocalBooks, updateUserBook } from './service.js'

const dedupeKey = (b: BookSummary) => `${b.title}|${b.authors[0] ?? ''}`.toLowerCase().replace(/[^\p{L}\p{N}|]/gu, '')

export function bookRoutes({ db, storage, externalApis }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/search', async (c) => {
      const q = (c.req.query('q') ?? '').trim().slice(0, 100)
      if (q.length < 2) throw new ApiError(400, 'validation_error', 'Введи хоча б 2 символи')

      // Our DB (Gutenberg catalog + user books + saved Open Library books) and Open Library in parallel.
      // If Open Library is slow or down, local results still come back.
      const [local, remote] = await Promise.all([
        searchLocalBooks(db, q),
        externalApis ? searchOpenLibrary(q).catch(() => []) : Promise.resolve([]),
      ])
      const seen = new Set(local.map(dedupeKey))
      const items = [...local, ...remote.filter((b) => !seen.has(dedupeKey(b)))]

      // Same query → same answer for everyone: let browsers and Vercel's CDN reuse it
      c.header('Cache-Control', 'public, max-age=300, s-maxage=3600')
      return c.json(items)
    })
    .get('/:ref', async (c) => {
      const book = await resolveBook(db, c.req.param('ref'), externalApis)
      return c.json(await getBookDetails(db, book, c.var.userId))
    })
    // Loaded separately by the client after the page is shown (see ensureDescription)
    .get('/:ref/description', async (c) => {
      const book = await resolveBook(db, c.req.param('ref'), false)
      return c.json({ description: (await ensureDescription(db, book, externalApis)) || null })
    })
    .post('/', async (c) => {
      const userId = authUserId(c)
      const book = await createUserBook(db, userId, await parseBody(c, bookInputSchema), storage)
      return c.json(await getBookDetails(db, book, userId), 201)
    })
    .put('/:id', async (c) => {
      const userId = authUserId(c)
      const book = await updateUserBook(db, userId, c.req.param('id'), await parseBody(c, bookInputSchema), storage)
      return c.json(await getBookDetails(db, book, userId))
    })
}
