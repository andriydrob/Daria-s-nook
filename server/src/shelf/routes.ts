import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { parseBody } from '../lib/errors.js'
import { shelfEntrySchema } from '../shared/schemas.js'
import { listShelf, parseSort, parseStatus, removeFromShelf, upsertShelfEntry } from './service.js'

/** The signed-in user's own shelf. Every route takes the user id from the token, never from the URL. */
export function shelfRoutes({ db, externalApis, googleBooksKey, push }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/', async (c) => {
      const items = await listShelf(db, authUserId(c), {
        status: parseStatus(c.req.query('status')),
        sort: parseSort(c.req.query('sort')),
        q: c.req.query('q')?.slice(0, 100),
      })
      return c.json(items)
    })
    // PUT = "make it so": the same call adds a book or updates its entry
    .put('/:bookRef', async (c) => {
      const entry = await upsertShelfEntry(db, authUserId(c), c.req.param('bookRef'), await parseBody(c, shelfEntrySchema), {
        external: externalApis && { googleBooksKey },
        push,
      })
      return c.json(entry)
    })
    .delete('/:bookId', async (c) => {
      await removeFromShelf(db, authUserId(c), c.req.param('bookId'))
      return c.body(null, 204)
    })
}
