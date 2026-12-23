import { and, asc, desc, eq, isNull, sql, type SQL } from 'drizzle-orm'
import { bookSummaryColumns, toBookSummary } from '../books/service.js'
import type { Db } from '../db/client.js'
import { books, posts, postLikes, postSaves, userBooks, users } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import type { Post } from '../shared/types.js'
import { notBlocked, userLiteColumns, visibleTo } from '../users/service.js'

const likesCount = sql<number>`(select count(*) from ${postLikes} l where l.post_id = ${posts.id})`.mapWith(Number)
const repliesCount = sql<number>`(select count(*) from ${posts} r where r.parent_id = ${posts.id})`.mapWith(Number)

/** Posts or replies with everything a card shows. `cursorTime` is only for the friends feed's cursor. */
export async function selectPosts(db: Db, viewerId: string, where: SQL | undefined, orderBy: SQL[], limit: number, offset = 0): Promise<{ post: Post; cursorTime: string }[]> {
  const rows = await db
    .select({
      post: posts,
      cursorTime: sql<string>`${posts.createdAt}::text`,
      user: userLiteColumns,
      book: bookSummaryColumns,
      likesCount,
      repliesCount,
      likedByMe: sql<boolean>`exists(select 1 from ${postLikes} l where l.post_id = ${posts.id} and l.user_id = ${viewerId})`,
      savedByMe: sql<boolean>`exists(select 1 from ${postSaves} s where s.post_id = ${posts.id} and s.user_id = ${viewerId})`,
    })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.userId))
    .leftJoin(books, eq(books.id, posts.bookId))
    .where(where)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset)
  return rows.map((r) => ({
    cursorTime: r.cursorTime,
    post: {
      type: 'post',
      id: r.post.id,
      body: r.post.body,
      createdAt: r.post.createdAt.toISOString(),
      user: r.user,
      book: r.book?.id ? toBookSummary(r.book) : null,
      imageUrl: r.post.imageUrl,
      savedByMe: r.savedByMe,
      likesCount: r.likesCount,
      likedByMe: r.likedByMe,
      repliesCount: r.repliesCount,
    },
  }))
}

/**
 * "For you": everyone's posts, scored like Hacker News: interest divided by age.
 * Discussion counts more than likes, and a book from the reader's own shelf counts most.
 * shortcut: scores every visible post per request, limit it to recent weeks when there are tens of thousands
 */
export async function recommendedPosts(db: Db, viewerId: string, limit: number, offset: number): Promise<Post[]> {
  const onMyShelf = sql`exists(select 1 from ${userBooks} ub where ub.user_id = ${viewerId} and ub.book_id = ${posts.bookId})`
  const score = sql`(1 + ${likesCount} + 2 * ${repliesCount} + case when ${onMyShelf} then 5 else 0 end)
    / power(extract(epoch from now() - ${posts.createdAt}) / 3600 + 2, 1.5)`
  const rows = await selectPosts(db, viewerId, and(isNull(posts.parentId), visibleTo(viewerId)), [desc(score), desc(posts.id)], limit, offset)
  return rows.map((r) => r.post)
}

/** The viewer's bookmarks, last saved first. A post they may no longer see is left out. */
export async function savedPosts(db: Db, viewerId: string, limit: number, offset: number): Promise<Post[]> {
  const savedAt = sql`(select s.created_at from ${postSaves} s where s.post_id = ${posts.id} and s.user_id = ${viewerId})`
  const rows = await selectPosts(db, viewerId, and(sql`${savedAt} is not null`, visibleTo(viewerId)), [desc(savedAt), desc(posts.id)], limit, offset)
  return rows.map((r) => r.post)
}

/** A post or reply the viewer may see. A reply is as visible as the post it belongs to, unless its own author is blocked. */
export async function findPost(db: Db, id: string, viewerId: string) {
  const [post] = /^[0-9a-f-]{36}$/.test(id) ? await db.select().from(posts).where(eq(posts.id, id)) : []
  const rootId = post?.parentId ?? post?.id
  const [visible] = rootId
    ? await db.select({ id: posts.id }).from(posts).innerJoin(users, eq(users.id, posts.userId)).where(and(eq(posts.id, rootId), visibleTo(viewerId)))
    : []
  const [author] = visible && post!.parentId ? await db.select({ id: users.id }).from(users).where(and(eq(users.id, post!.userId), notBlocked(viewerId))) : [visible]
  if (!post || !author) throw new ApiError(404, 'post_not_found', 'Допис не знайдено')
  return post
}

// shortcut: first 200 replies, add cursor pagination when discussions get that long
export const listReplies = async (db: Db, viewerId: string, postId: string) =>
  (await selectPosts(db, viewerId, and(eq(posts.parentId, postId), notBlocked(viewerId)), [asc(posts.createdAt), asc(posts.id)], 200)).map((r) => r.post)

export async function getPost(db: Db, viewerId: string, id: string): Promise<Post> {
  const [row] = await selectPosts(db, viewerId, eq(posts.id, id), [asc(posts.id)], 1)
  return row!.post
}
