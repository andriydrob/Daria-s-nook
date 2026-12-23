import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { resolveBook } from '../books/service.js'
import { postLikes, posts, postSaves } from '../db/schema.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { notifyReply } from '../push/notify.js'
import { postSchema, replySchema } from '../shared/schemas.js'
import type { PostThread } from '../shared/types.js'
import { deleteUpload, isOwnUpload } from '../uploads/storage.js'
import { findPost, getPost, listReplies } from './service.js'

export function postRoutes({ db, push, storage, externalApis, googleBooksKey }: AppConfig) {
  return new Hono<AppEnv>()
    .post('/', async (c) => {
      const userId = authUserId(c)
      const { body, bookId, imageUrl } = await parseBody(c, postSchema)
      // Photos readers attach (to notes and posts) share the 'notes' bucket
      if (imageUrl && !isOwnUpload(storage, 'notes', userId, imageUrl)) {
        throw new ApiError(400, 'validation_error', 'Це фото не завантажене через Nook', { imageUrl: 'Невідоме фото' })
      }
      const book = bookId ? await resolveBook(db, bookId, externalApis && { googleBooksKey }) : null
      const [created] = await db.insert(posts).values({ userId, body, imageUrl, bookId: book?.id }).returning({ id: posts.id })
      return c.json(await getPost(db, userId, created!.id), 201)
    })
    .get('/:id', async (c) => {
      const userId = authUserId(c)
      const found = await findPost(db, c.req.param('id'), userId)
      const id = found.parentId ?? found.id
      const [post, replies] = await Promise.all([getPost(db, userId, id), listReplies(db, userId, id)])
      return c.json({ post, replies } satisfies PostThread)
    })
    .post('/:id/replies', async (c) => {
      const userId = authUserId(c)
      const { body } = await parseBody(c, replySchema)
      const found = await findPost(db, c.req.param('id'), userId)
      const parentId = found.parentId ?? found.id // one level deep: answering a reply joins the same discussion
      const [created] = await db.insert(posts).values({ userId, body, parentId }).returning({ id: posts.id })
      if (found.userId !== userId) await notifyReply(db, push, found.userId, userId, parentId, body)
      return c.json(await getPost(db, userId, created!.id), 201)
    })
    .delete('/:id', async (c) => {
      const userId = authUserId(c)
      const id = c.req.param('id')
      // Owner check is in the WHERE; replies and likes go with the post. Your own reply can go even if you no longer see the discussion
      const [post] = /^[0-9a-f-]{36}$/.test(id) ? await db.delete(posts).where(and(eq(posts.id, id), eq(posts.userId, userId))).returning() : []
      if (!post) await findPost(db, id, userId) // 404 if there's nothing to see
      if (!post) throw new ApiError(403, 'not_your_post', 'Видалити можна лише свій допис')
      await deleteUpload(storage, 'notes', userId, post.imageUrl)
      return c.body(null, 204)
    })
    .post('/:id/save', async (c) => {
      const userId = authUserId(c)
      const post = await findPost(db, c.req.param('id'), userId)
      if (post.parentId) throw new ApiError(400, 'not_a_post', 'Зберегти можна лише допис')
      await db.insert(postSaves).values({ postId: post.id, userId }).onConflictDoNothing()
      return c.body(null, 204)
    })
    // No visibility check: a bookmark can be removed even if the profile has closed since
    .delete('/:id/save', async (c) => {
      const userId = authUserId(c)
      const id = c.req.param('id')
      if (/^[0-9a-f-]{36}$/.test(id)) await db.delete(postSaves).where(and(eq(postSaves.postId, id), eq(postSaves.userId, userId)))
      return c.body(null, 204)
    })
    .post('/:id/like', async (c) => {
      const userId = authUserId(c)
      const post = await findPost(db, c.req.param('id'), userId)
      await db.insert(postLikes).values({ postId: post.id, userId }).onConflictDoNothing()
      return c.body(null, 204)
    })
    .delete('/:id/like', async (c) => {
      const userId = authUserId(c)
      const post = await findPost(db, c.req.param('id'), userId)
      await db.delete(postLikes).where(and(eq(postLikes.postId, post.id), eq(postLikes.userId, userId)))
      return c.body(null, 204)
    })
}
