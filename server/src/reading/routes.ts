import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { parseBody } from '../lib/errors.js'
import { finishSessionSchema, noteSchema, startSessionSchema, timerTapSchema } from '../shared/schemas.js'
import { addNote, deleteNote, listNotes } from './notes.js'
import {
  cancelSession,
  checkTimeZone,
  finishSession,
  getActiveSession,
  getBookReading,
  getMonthStats,
  getReadingNow,
  pauseSession,
  resumeSession,
  startSession,
} from './service.js'

/** Reading timer, per-book diary and monthly stats. Everything here is the signed-in reader's own data. */
export function readingRoutes({ db, externalApis, googleBooksKey, storage, push }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/active', async (c) => c.json(await getActiveSession(db, authUserId(c))))
    .post('/sessions', async (c) => {
      const { bookId, at } = await parseBody(c, startSessionSchema)
      return c.json(await startSession(db, authUserId(c), bookId, { external: externalApis && { googleBooksKey }, push }, at), 201)
    })
    .post('/sessions/:id/finish', async (c) => {
      const { endPage } = await parseBody(c, finishSessionSchema)
      return c.json(await finishSession(db, authUserId(c), c.req.param('id'), endPage))
    })
    .post('/sessions/:id/pause', async (c) => {
      const body = await parseBody(c, timerTapSchema)
      return c.json(await pauseSession(db, authUserId(c), c.req.param('id'), body?.at))
    })
    .post('/sessions/:id/resume', async (c) => {
      const body = await parseBody(c, timerTapSchema)
      return c.json(await resumeSession(db, authUserId(c), c.req.param('id'), body?.at))
    })
    .delete('/sessions/:id', async (c) => {
      await cancelSession(db, authUserId(c), c.req.param('id'))
      return c.body(null, 204)
    })
    .get('/books/:bookId', async (c) => c.json(await getBookReading(db, authUserId(c), c.req.param('bookId'))))
    .get('/books/:bookId/notes', async (c) => c.json(await listNotes(db, authUserId(c), c.req.param('bookId'))))
    .post('/books/:bookId/notes', async (c) => {
      const input = await parseBody(c, noteSchema)
      return c.json(await addNote(db, storage, authUserId(c), c.req.param('bookId'), input), 201)
    })
    .delete('/notes/:id', async (c) => {
      await deleteNote(db, storage, authUserId(c), c.req.param('id'))
      return c.body(null, 204)
    })
    .get('/month', async (c) => {
      const userId = authUserId(c)
      const tz = checkTimeZone(c.req.query('tz') ?? 'Europe/Kyiv')
      return c.json(await getMonthStats(db, userId, c.req.query('month') ?? '', tz))
    })
    .get('/now', async (c) => c.json(await getReadingNow(db, authUserId(c))))
}
