import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { bookSummaryColumns, toBookSummary } from '../books/service.js'
import { activities, books, follows, reviews, users } from '../db/schema.js'
import type { FeedItem, Page } from '../shared/types.js'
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
 * Activity of people the user follows, newest first.
 * Keyset pagination (WHERE (created_at, id) < cursor) instead of OFFSET: stays fast on deep pages
 * and doesn't skip or repeat items when new activity arrives while scrolling.
 */
export function feedRoutes({ db }: AppConfig) {
  return new Hono<AppEnv>().get('/', async (c) => {
    const userId = authUserId(c)
    const cursor = decodeCursor(c.req.query('cursor'))
    const followees = db.select({ id: follows.followeeId }).from(follows).where(acceptedFolloweesOf(userId))

    const rows = await db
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
          cursor ? sql`(${activities.createdAt}, ${activities.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)` : undefined,
        ),
      )
      .orderBy(desc(activities.createdAt), desc(activities.id))
      .limit(PAGE_SIZE + 1) // one extra row tells us whether there is a next page

    const pageRows = rows.slice(0, PAGE_SIZE)
    const last = pageRows.at(-1)
    const page: Page<FeedItem> = {
      items: pageRows.map((r) => ({
        id: r.id,
        type: r.type,
        rating: r.rating,
        createdAt: r.createdAt.toISOString(),
        user: r.user,
        book: toBookSummary(r.book),
        review: r.review?.id ? { id: r.review.id, body: r.review.body.slice(0, 280) } : null,
      })),
      nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last.cursorTime, last.id) : null,
    }
    return c.json(page)
  })
}
