import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { parseBody } from '../lib/errors.js'
import { finishSessionSchema, startSessionSchema } from '../shared/schemas.js'
import {
  cancelSession,
  checkTimeZone,
  finishSession,
  getActiveSession,
  getBookReading,
  getMonthStats,
  getReadingNow,
  startSession,
} from './service.js'

/** Reading timer, per-book diary and monthly stats. Everything here is the signed-in reader's own data. */
export function readingRoutes({ db, externalApis, googleBooksKey }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/active', async (c) => c.json(await getActiveSession(db, authUserId(c))))
    .post('/sessions', async (c) => {
      const { bookId } = await parseBody(c, startSessionSchema)
      return c.json(await startSession(db, authUserId(c), bookId, externalApis && { googleBooksKey }), 201)
    })
    .post('/sessions/:id/finish', async (c) => {
      const { endPage } = await parseBody(c, finishSessionSchema)
      return c.json(await finishSession(db, authUserId(c), c.req.param('id'), endPage))
    })
    .delete('/sessions/:id', async (c) => {
      await cancelSession(db, authUserId(c), c.req.param('id'))
      return c.body(null, 204)
    })
    .get('/books/:bookId', async (c) => c.json(await getBookReading(db, authUserId(c), c.req.param('bookId'))))
    .get('/month', async (c) => {
      const userId = authUserId(c)
      const tz = checkTimeZone(c.req.query('tz') ?? 'Europe/Kyiv')
      return c.json(await getMonthStats(db, userId, c.req.query('month') ?? '', tz))
    })
    .get('/now', async (c) => c.json(await getReadingNow(db, authUserId(c))))
}
