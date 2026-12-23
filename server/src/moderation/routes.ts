import { and, desc, eq, isNull, or } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { blocks, follows, reports, users } from '../db/schema.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { findPost } from '../posts/service.js'
import { reportSchema } from '../shared/schemas.js'
import { findUserByUsername, userLiteColumns } from '../users/service.js'

/** Blocking other readers and reporting them or their posts. */
export function moderationRoutes({ db }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/me/blocks', async (c) =>
      c.json(
        await db
          .select(userLiteColumns)
          .from(blocks)
          .innerJoin(users, eq(users.id, blocks.blockedId))
          .where(eq(blocks.blockerId, authUserId(c)))
          .orderBy(desc(blocks.createdAt)),
      ),
    )
    // Looked up without a viewer: blocking back (and undoing it) works even when they blocked you first
    .post('/users/:username/block', async (c) => {
      const userId = authUserId(c)
      const other = await findUserByUsername(db, c.req.param('username'))
      if (other.id === userId) throw new ApiError(400, 'cannot_block_self', 'Себе заблокувати не вийде')
      await db.transaction(async (tx) => {
        await tx.insert(blocks).values({ blockerId: userId, blockedId: other.id }).onConflictDoNothing()
        // Follows and requests end both ways, and don't come back after unblocking
        await tx
          .delete(follows)
          .where(or(and(eq(follows.followerId, userId), eq(follows.followeeId, other.id)), and(eq(follows.followerId, other.id), eq(follows.followeeId, userId))))
      })
      return c.body(null, 204)
    })
    .delete('/users/:username/block', async (c) => {
      const userId = authUserId(c)
      const other = await findUserByUsername(db, c.req.param('username'))
      await db.delete(blocks).where(and(eq(blocks.blockerId, userId), eq(blocks.blockedId, other.id)))
      return c.body(null, 204)
    })
    .post('/reports', async (c) => {
      const reporterId = authUserId(c)
      const { username, postId, reason, details } = await parseBody(c, reportSchema)
      const post = postId ? await findPost(db, postId, reporterId) : null
      const reportedUserId = post ? post.userId : (await findUserByUsername(db, username!, reporterId)).id
      if (reportedUserId === reporterId) throw new ApiError(400, 'cannot_report_self', 'На себе поскаржитися не вийде')
      const [existing] = await db
        .select({ id: reports.id })
        .from(reports)
        .where(and(eq(reports.reporterId, reporterId), eq(reports.reportedUserId, reportedUserId), post ? eq(reports.postId, post.id) : isNull(reports.postId), isNull(reports.resolvedAt)))
      // The same complaint again updates the open one: nobody can flood the list
      if (existing) await db.update(reports).set({ reason, details }).where(eq(reports.id, existing.id))
      else await db.insert(reports).values({ reporterId, reportedUserId, postId: post?.id, postBody: post?.body, postImageUrl: post?.imageUrl, reason, details })
      return c.body(null, 204)
    })
}
