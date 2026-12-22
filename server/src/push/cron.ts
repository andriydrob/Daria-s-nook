import { and, eq, gte, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { books, follows, userBooks, users } from '../db/schema.js'
import { sendPush, type PushConfig, type PushMessage } from './send.js'
import { lang, texts } from './texts.js'

/** Recommendations go out once a week: Sunday, 11:00 in the reader's own time zone. */
const RECOMMEND_DAY = 0
const RECOMMEND_HOUR = 11

// Correlated subqueries are written with table-qualified names: Drizzle leaves columns unqualified in sql``,
// and inside a subquery a bare "id" would mean the inner table's id
const hasDevice = sql`exists(select 1 from push_subscriptions ps where ps.user_id = "users"."id")`
const localHour = sql<number>`extract(hour from now() at time zone "users"."time_zone")::int`

/**
 * The hourly job: only what depends on the clock. Friends' news goes out the moment it happens (notify.ts).
 * Each part only looks at "this hour", so a missed run never floods anyone later.
 */
export async function runHourly(db: Db, push: PushConfig) {
  const [reminders, recommendations] = await Promise.all([sendReminders(db, push), sendRecommendations(db, push)])
  return { reminders, recommendations }
}

/** "Time to read" at the hour the reader chose, unless they already read today. */
async function sendReminders(db: Db, push: PushConfig) {
  const readToday = sql`exists(select 1 from reading_sessions rs where rs.user_id = "users"."id"
    and (rs.started_at at time zone "users"."time_zone")::date = (now() at time zone "users"."time_zone")::date)`
  const currentBook = sql`from user_books ub join books b on b.id = ub.book_id
    where ub.user_id = "users"."id" and ub.status = 'reading' order by ub.updated_at desc limit 1`
  const due = await db
    .select({
      id: users.id,
      language: users.language,
      // The book they're in the middle of, to make the reminder personal
      book: sql<string | null>`(select b.title ${currentBook})`,
      bookId: sql<string | null>`(select b.id ${currentBook})`,
    })
    .from(users)
    .where(and(sql`${users.reminderHour} = ${localHour}`, hasDevice, sql`not ${readToday}`))

  await Promise.all(
    due.map((u) => {
      const t = texts[lang(u.language)]
      const message: PushMessage = { title: t.reminderTitle, body: t.reminder(u.book), url: u.bookId ? `/books/${u.bookId}/read` : '/shelves', tag: 'reminder' }
      return sendPush(db, push, u.id, message)
    }),
  )
  return due.length
}

/** Weekly: the book friends rated highest lately that isn't on the reader's shelves yet. */
async function sendRecommendations(db: Db, push: PushConfig) {
  const due = await db
    .select({ id: users.id, language: users.language })
    .from(users)
    .where(
      and(
        eq(users.notifyRecommendations, true),
        sql`extract(dow from now() at time zone "users"."time_zone") = ${RECOMMEND_DAY}`,
        sql`${localHour} = ${RECOMMEND_HOUR}`,
        hasDevice,
      ),
    )

  let sent = 0
  for (const u of due) {
    const [pick] = await db
      .select({ id: books.id, title: books.title, authors: books.authors })
      .from(userBooks)
      .innerJoin(follows, and(eq(follows.followeeId, userBooks.userId), eq(follows.followerId, u.id), eq(follows.accepted, true)))
      .innerJoin(books, eq(books.id, userBooks.bookId))
      .where(
        and(
          eq(userBooks.status, 'read'),
          gte(userBooks.rating, 4),
          gte(userBooks.updatedAt, sql`now() - interval '90 days'`),
          sql`not exists(select 1 from user_books mine where mine.user_id = ${u.id} and mine.book_id = "books"."id")`,
        ),
      )
      .groupBy(books.id)
      .orderBy(sql`count(*) desc`, sql`avg(${userBooks.rating}) desc`)
      .limit(1)
    if (!pick) continue // nothing new from friends this time: better silence than a random book
    const t = texts[lang(u.language)]
    await sendPush(db, push, u.id, { title: t.recommendTitle, body: t.recommend(pick.title, pick.authors[0] ?? ''), url: `/books/${pick.id}`, tag: 'recommendation' })
    sent++
  }
  return sent
}
