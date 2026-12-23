import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { bookSummaryColumns, toBookSummary } from '../books/service.js'
import { activities, books, follows, posts, reviews, users } from '../db/schema.js'
import { recommendedPosts, savedPosts, selectPosts } from '../posts/service.js'
import type { FeedItem, Page, Post } from '../shared/types.js'
import { acceptedFolloweesOf, userLiteColumns } from '../users/service.js'

const PAGE_SIZE = 20

// Cursor = position of the last item seen: "<created_at>|<id>". Opaque to the client (base64url).
// created_at goes as Postgres text to keep microseconds, which a JS Date would cut off.
const encodeCursor = (createdAt: string, id: string) => Buffer.from(`${createdAt}|${id}`).toString('base64url')
function decodeCursor(cursor: string | undefined) {
  if (!cursor) return null
  const [createdAt, id] = Buffer.from(cursor, 'base64url').toString().split('|')
  return createdAt && id && /^[0-9a-f-]{36}$/.test(id) && !Number.isNaN(Date.parse(createdAt)) ? { createdAt, id } : null
}

/**
 * GET / : book news of people the user follows, plus with ?tab=friends their (and the user's own) posts, newest first.
 * Without `tab` it's news only: the previous app version, still cached on phones, can't show posts.
 * Keyset pagination (WHERE (created_at, id) < cursor) instead of OFFSET: stays fast on deep pages
 * and doesn't skip or repeat items when new activity arrives while scrolling.
 */
export function feedRoutes({ db }: AppConfig) {
  // Scores change over time, so these pages go by offset; the client drops a post it already has
  const pageByOffset = async (c: Context<AppEnv>, load: typeof recommendedPosts) => {
    const offset = Math.min(Math.max(Number.parseInt(c.req.query('cursor') ?? '0') || 0, 0), 10_000)
    const items = await load(db, authUserId(c), PAGE_SIZE + 1, offset)
    const page: Page<Post> = { items: items.slice(0, PAGE_SIZE), nextCursor: items.length > PAGE_SIZE ? String(offset + PAGE_SIZE) : null }
    return c.json(page)
  }

  return new Hono<AppEnv>()
    .get('/for-you', (c) => pageByOffset(c, recommendedPosts))
    .get('/saved', (c) => pageByOffset(c, savedPosts))
    .get('/', async (c) => {
    const userId = authUserId(c)
    const cursor = decodeCursor(c.req.query('cursor'))
    const followees = db.select({ id: follows.followeeId }).from(follows).where(acceptedFolloweesOf(userId))

    const olderThanCursor = (table: typeof activities | typeof posts) =>
      cursor ? sql`(${table.createdAt}, ${table.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)` : undefined

    const news = db
      .select({
        id: activities.id,
        type: activities.type,
        rating: activities.rating,
        createdAt: activities.createdAt,
        cursorTime: sql<string>`${activities.createdAt}::text`,
        user: userLiteColumns,
        book: bookSummaryColumns,
        review: { id: reviews.id, body: reviews.body },
      })
      .from(activities)
      .innerJoin(users, eq(users.id, activities.userId))
      .innerJoin(books, eq(books.id, activities.bookId))
      .leftJoin(reviews, eq(reviews.id, activities.reviewId))
      .where(
        and(
          inArray(activities.userId, followees),
          olderThanCursor(activities),
        ),
      )
      .orderBy(desc(activities.createdAt), desc(activities.id))
      .limit(PAGE_SIZE + 1) // one extra row tells us whether there is a next page

    const friendsPosts =
      c.req.query('tab') === 'friends'
        ? selectPosts(
            db,
            userId,
            and(isNull(posts.parentId), or(eq(posts.userId, userId), inArray(posts.userId, followees)), olderThanCursor(posts)),
            [desc(posts.createdAt), desc(posts.id)],
            PAGE_SIZE + 1,
          )
        : []

    const [newsRows, postRows] = await Promise.all([news, friendsPosts])
    const rows: { cursorTime: string; item: FeedItem | Post }[] = [
      ...newsRows.map((r) => ({
        cursorTime: r.cursorTime,
        item: {
          id: r.id,
          type: r.type,
          rating: r.rating,
          createdAt: r.createdAt.toISOString(),
          user: r.user,
          book: toBookSummary(r.book),
          review: r.review?.id ? { id: r.review.id, body: r.review.body.slice(0, 280) } : null,
        },
      })),
      ...postRows.map((r) => ({ cursorTime: r.cursorTime, item: r.post })),
    ]
    // Same order as in SQL: Postgres timestamps of one time zone compare correctly as text
    const position = (r: (typeof rows)[number]) => `${r.cursorTime}|${r.item.id}`
    rows.sort((a, b) => (position(a) < position(b) ? 1 : -1))

    const pageRows = rows.slice(0, PAGE_SIZE)
    const last = pageRows.at(-1)
    const page: Page<FeedItem | Post> = {
      items: pageRows.map((r) => r.item),
      nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last.cursorTime, last.item.id) : null,
    }
    return c.json(page)
  })
}
