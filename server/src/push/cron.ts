import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from '../db/client.js'
import { activities, books, follows, userBooks, users } from '../db/schema.js'
import { sendPush, type PushConfig, type PushMessage } from './send.js'

type Lang = 'uk' | 'en'
const lang = (l: string): Lang => (l === 'en' ? 'en' : 'uk')

// Notification texts live here, not in the client bundle: the server sends them while the app is closed
const texts = {
  uk: {
    reminderTitle: 'Час почитати 📖',
    reminder: (title: string | null) => (title ? `«${title}» чекає на тебе` : 'Кілька сторінок перед сном?'),
    friendsTitle: 'Новини від друзів',
    started: (name: string, title: string) => `${name} почав(-ла) «${title}»`,
    finished: (name: string, title: string) => `${name} дочитав(-ла) «${title}»`,
    more: (n: number) => ` і ще ${n}`,
    recommendTitle: 'Що почитати далі ✨',
    recommend: (title: string, author: string) => `«${title}»${author ? `, ${author}` : ''}: друзям сподобалось`,
  },
  en: {
    reminderTitle: 'Time to read 📖',
    reminder: (title: string | null) => (title ? `“${title}” is waiting for you` : 'A few pages before bed?'),
    friendsTitle: 'News from friends',
    started: (name: string, title: string) => `${name} started “${title}”`,
    finished: (name: string, title: string) => `${name} finished “${title}”`,
    more: (n: number) => ` and ${n} more`,
    recommendTitle: 'What to read next ✨',
    recommend: (title: string, author: string) => `“${title}”${author ? ` by ${author}` : ''}: your friends loved it`,
  },
} satisfies Record<Lang, unknown>

/** Recommendations go out once a week: Sunday, 11:00 in the reader's own time zone. */
const RECOMMEND_DAY = 0
const RECOMMEND_HOUR = 11

// Correlated subqueries are written with table-qualified names: Drizzle leaves columns unqualified in sql``,
// and inside a subquery a bare "id" would mean the inner table's id
const hasDevice = sql`exists(select 1 from push_subscriptions ps where ps.user_id = "users"."id")`
const localHour = sql<number>`extract(hour from now() at time zone "users"."time_zone")::int`

/**
 * The hourly job. Each part only looks at "this hour", so running it twice in an hour can repeat a
 * message, but a missed run never floods anyone later.
 */
export async function runHourly(db: Db, push: PushConfig, now: Date) {
  const [reminders, digests, recommendations] = await Promise.all([
    sendReminders(db, push),
    sendFriendDigests(db, push, now),
    sendRecommendations(db, push),
  ])
  return { reminders, digests, recommendations }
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

/** One message per reader about friends who started or finished a book during the previous hour. */
async function sendFriendDigests(db: Db, push: PushConfig, now: Date) {
  const hourEnd = new Date(now)
  hourEnd.setUTCMinutes(0, 0, 0)
  const hourStart = new Date(hourEnd.getTime() - 60 * 60 * 1000)

  const friend = alias(users, 'friend')
  const rows = await db
    .select({
      recipientId: users.id,
      language: users.language,
      friendName: friend.displayName,
      type: activities.type,
      title: books.title,
      bookId: books.id,
    })
    .from(activities)
    .innerJoin(follows, and(eq(follows.followeeId, activities.userId), eq(follows.accepted, true)))
    .innerJoin(users, eq(users.id, follows.followerId))
    .innerJoin(friend, eq(friend.id, activities.userId))
    .innerJoin(books, eq(books.id, activities.bookId))
    .where(
      and(
        inArray(activities.type, ['started_reading', 'finished_reading']),
        gte(activities.createdAt, hourStart),
        lt(activities.createdAt, hourEnd),
        eq(users.notifyFriends, true),
        hasDevice,
      ),
    )
    .orderBy(desc(activities.createdAt))

  const byRecipient = new Map<string, typeof rows>()
  for (const r of rows) byRecipient.set(r.recipientId, [...(byRecipient.get(r.recipientId) ?? []), r])
  await Promise.all(
    [...byRecipient].map(([recipientId, items]) => {
      const first = items[0]!
      const t = texts[lang(first.language)]
      const line = first.type === 'finished_reading' ? t.finished(first.friendName, first.title) : t.started(first.friendName, first.title)
      const body = items.length > 1 ? line + t.more(items.length - 1) : line
      return sendPush(db, push, recipientId, { title: t.friendsTitle, body, url: items.length > 1 ? '/' : `/books/${first.bookId}`, tag: 'friends' })
    }),
  )
  return byRecipient.size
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
