import { and, desc, eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { resolveBook } from '../books/service.js'
import type { Db } from '../db/client.js'
import { activities, follows, reviewLikes, reviews, userBooks, users } from '../db/schema.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { reviewSchema } from '../shared/schemas.js'
import type { Review } from '../shared/types.js'
import { userLiteColumns } from '../users/service.js'

// shortcut: newest/most liked 100 per book, no pagination yet
async function listReviews(db: Db, bookId: string, viewerId: string | undefined, onlyId?: string): Promise<Review[]> {
  const likesCount = sql<number>`(select count(*) from ${reviewLikes} where ${reviewLikes.reviewId} = ${reviews.id})`.mapWith(Number)
  const likedByMe = viewerId
    ? sql<boolean>`exists(select 1 from ${reviewLikes} where ${reviewLikes.reviewId} = ${reviews.id} and ${reviewLikes.userId} = ${viewerId})`
    : sql<boolean>`false`

  const rows = await db
    .select({ review: reviews, user: userLiteColumns, rating: userBooks.rating, likesCount, likedByMe })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.userId))
    // The star rating lives on the reviewer's shelf entry
    .leftJoin(userBooks, and(eq(userBooks.userId, reviews.userId), eq(userBooks.bookId, reviews.bookId)))
    .where(
      and(
        eq(reviews.bookId, bookId),
        onlyId ? eq(reviews.id, onlyId) : undefined,
        // Closed profiles: their reviews are seen only by themselves and approved followers
        viewerId
          ? sql`(not ${users.isPrivate} or ${users.id} = ${viewerId} or exists(select 1 from ${follows} where ${follows.followerId} = ${viewerId} and ${follows.followeeId} = ${users.id} and ${follows.accepted}))`
          : sql`not ${users.isPrivate}`,
      ),
    )
    .orderBy(desc(likesCount), desc(reviews.createdAt))
    .limit(100)

  return rows.map((r) => ({
    id: r.review.id,
    body: r.review.body,
    spoiler: r.review.spoiler,
    rating: r.rating,
    createdAt: r.review.createdAt.toISOString(),
    updatedAt: r.review.updatedAt.toISOString(),
    user: r.user,
    likesCount: r.likesCount,
    likedByMe: Boolean(r.likedByMe),
  }))
}

async function findReview(db: Db, id: string) {
  const [review] = /^[0-9a-f-]{36}$/.test(id) ? await db.select().from(reviews).where(eq(reviews.id, id)) : []
  if (!review) throw new ApiError(404, 'review_not_found', 'Рецензію не знайдено')
  return review
}

export function reviewRoutes({ db }: AppConfig) {
  return new Hono<AppEnv>()
    .get('/books/:id/reviews', async (c) => {
      const book = await resolveBook(db, c.req.param('id'), false)
      return c.json(await listReviews(db, book.id, c.var.userId))
    })
    // One review per user and book: PUT creates it or replaces the text
    .put('/books/:id/review', async (c) => {
      const userId = authUserId(c)
      const book = await resolveBook(db, c.req.param('id'), false)
      const { body, spoiler } = await parseBody(c, reviewSchema)

      const reviewId = await db.transaction(async (tx) => {
        const [existing] = await tx.select({ id: reviews.id }).from(reviews).where(and(eq(reviews.userId, userId), eq(reviews.bookId, book.id)))
        const [saved] = await tx
          .insert(reviews)
          .values({ userId, bookId: book.id, body, spoiler })
          .onConflictDoUpdate({ target: [reviews.userId, reviews.bookId], set: { body, spoiler, updatedAt: new Date() } })
          .returning({ id: reviews.id })
        // Feed item only for a new review, not for every edit
        if (!existing) await tx.insert(activities).values({ userId, bookId: book.id, type: 'reviewed', reviewId: saved!.id })
        return saved!.id
      })

      const [review] = await listReviews(db, book.id, userId, reviewId)
      return c.json(review)
    })
    .delete('/books/:id/review', async (c) => {
      const userId = authUserId(c)
      const book = await resolveBook(db, c.req.param('id'), false)
      // Owner check is in the WHERE: a user can only ever delete their own review
      const deleted = await db.delete(reviews).where(and(eq(reviews.userId, userId), eq(reviews.bookId, book.id))).returning({ id: reviews.id })
      if (!deleted.length) throw new ApiError(404, 'review_not_found', 'Рецензію не знайдено')
      return c.body(null, 204)
    })
    .post('/reviews/:id/like', async (c) => {
      const userId = authUserId(c)
      const review = await findReview(db, c.req.param('id'))
      if (review.userId === userId) throw new ApiError(400, 'own_review', 'Свою рецензію вподобати не можна')
      await db.insert(reviewLikes).values({ reviewId: review.id, userId }).onConflictDoNothing()
      return c.body(null, 204)
    })
    .delete('/reviews/:id/like', async (c) => {
      const userId = authUserId(c)
      const review = await findReview(db, c.req.param('id'))
      await db.delete(reviewLikes).where(and(eq(reviewLikes.reviewId, review.id), eq(reviewLikes.userId, userId)))
      return c.body(null, 204)
    })
}
