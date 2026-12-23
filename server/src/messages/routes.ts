import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { parseBody } from '../lib/errors.js'
import { messageSchema } from '../shared/schemas.js'
import { findUserByUsername } from '../users/service.js'
import { answerChatRequest, getThread, listConversations, sendMessage } from './service.js'

export function messageRoutes({ db, push }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listConversations(db, authUserId(c))))
    .get('/:username', async (c) => {
      const userId = authUserId(c)
      return c.json(await getThread(db, userId, await findUserByUsername(db, c.req.param('username'), userId)))
    })
    .post('/:username', async (c) => {
      const userId = authUserId(c)
      const message = await parseBody(c, messageSchema)
      const other = await findUserByUsername(db, c.req.param('username'), userId)
      await sendMessage(db, push, userId, other, message)
      return c.json(await getThread(db, userId, other), 201)
    })
    .post('/:username/request', async (c) => {
      const userId = authUserId(c)
      await answerChatRequest(db, userId, await findUserByUsername(db, c.req.param('username'), userId), true)
      return c.body(null, 204)
    })
    .delete('/:username/request', async (c) => {
      const userId = authUserId(c)
      await answerChatRequest(db, userId, await findUserByUsername(db, c.req.param('username'), userId), false)
      return c.body(null, 204)
    })
}
