import { and, desc, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import type { External } from '../books/service.js'
import { bookSummaryColumns, resolveBook, toBookSummary } from '../books/service.js'
import type { Db } from '../db/client.js'
import { books, follows, readingSessions, userBooks, users } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import type { PushConfig } from '../push/send.js'
import type { ActiveSession, BookReading, MonthStats, ReadingNow, ReadingSession } from '../shared/types.js'
import { upsertShelfEntry } from '../shelf/service.js'
import { acceptedFolloweesOf, userLiteColumns } from '../users/service.js'

/** A timer left running overnight would ruin the stats: a session counts for at most this long. */
export const MAX_SESSION_MS = 8 * 60 * 60 * 1000

/** Minutes actually read: the wall-clock span minus the pauses. */
const minutesRead = (from: Date, to: Date, pausedSeconds: number) =>
  Math.max(0, Math.round((to.getTime() - from.getTime() - pausedSeconds * 1000) / 60_000))

/**
 * Reading speed from past sessions. Sessions under a minute or without pages turned are skipped:
 * "9 pages in 10 seconds" would otherwise claim thousands of pages per hour.
 */
export function pagesPerHour(sessions: Pick<ReadingSession, 'startPage' | 'endPage' | 'minutes'>[]): number | null {
  const counted = sessions.filter((s) => s.minutes >= 1 && s.endPage > s.startPage)
  const minutes = counted.reduce((sum, s) => sum + s.minutes, 0)
  const pages = counted.reduce((sum, s) => sum + s.endPage - s.startPage, 0)
  return minutes > 0 ? Math.round((pages / minutes) * 60) : null
}

const sessionColumns = {
  id: readingSessions.id,
  startedAt: readingSessions.startedAt,
  pausedAt: readingSessions.pausedAt,
  pausedSeconds: readingSessions.pausedSeconds,
  startPage: readingSessions.startPage,
  book: bookSummaryColumns,
  totalPages: sql<number | null>`coalesce(${userBooks.totalPages}, ${books.pageCount})`,
}

export async function getActiveSession(db: Db, userId: string): Promise<ActiveSession | null> {
  const [row] = await db
    .select(sessionColumns)
    .from(readingSessions)
    .innerJoin(books, eq(books.id, readingSessions.bookId))
    .leftJoin(userBooks, and(eq(userBooks.userId, userId), eq(userBooks.bookId, readingSessions.bookId)))
    .where(and(eq(readingSessions.userId, userId), isNull(readingSessions.endedAt)))
  return row
    ? { ...row, startedAt: row.startedAt.toISOString(), pausedAt: row.pausedAt?.toISOString() ?? null, book: toBookSummary(row.book) }
    : null
}

/** Starts the timer. The book moves to "Reading" if it isn't there yet (re-reading starts from page 0). */
/** How far back a client's tap time is believed. Anything older, newer than now or missing → the server's own clock. */
const MAX_TAP_DELAY_MS = 60_000
export function tapDate(at: string | undefined, now = Date.now()) {
  const time = at ? Date.parse(at) : NaN
  return new Date(time <= now && time >= now - MAX_TAP_DELAY_MS ? time : now)
}

export async function startSession(
  db: Db,
  userId: string,
  bookRef: string,
  options: { external: External; push: PushConfig | null },
  at?: string,
): Promise<ActiveSession> {
  const { external } = options
  const book = await resolveBook(db, bookRef, external)
  const active = await getActiveSession(db, userId)
  if (active?.book.id === book.id) return active
  if (active) throw new ApiError(409, 'session_active', `Спершу заверши читання «${active.book.title}»`)

  const [entry] = await db.select().from(userBooks).where(and(eq(userBooks.userId, userId), eq(userBooks.bookId, book.id)))
  const shelf =
    entry?.status === 'reading'
      ? { currentPage: entry.currentPage }
      : await upsertShelfEntry(db, userId, book.id, { status: 'reading', ...(entry?.status === 'read' ? { currentPage: 0 } : {}) }, options)

  try {
    await db.insert(readingSessions).values({ userId, bookId: book.id, startPage: shelf.currentPage ?? 0, startedAt: tapDate(at) })
  } catch (err) {
    // Two taps from two devices at once: the unique index lets only one timer exist
    if ((err as { code?: string }).code === '23505') throw new ApiError(409, 'session_active', 'Таймер уже запущено')
    throw err
  }
  return (await getActiveSession(db, userId))!
}

async function findOwnActive(db: Db, userId: string, sessionId: string) {
  const [session] = /^[0-9a-f-]{36}$/.test(sessionId)
    ? await db
        .select()
        .from(readingSessions)
        .where(and(eq(readingSessions.id, sessionId), eq(readingSessions.userId, userId), isNull(readingSessions.endedAt)))
    : []
  if (!session) throw new ApiError(404, 'session_not_found', 'Таймер уже зупинено')
  return session
}

/** Pauses the timer: time on pause is not counted as reading. Pausing twice changes nothing. */
export async function pauseSession(db: Db, userId: string, sessionId: string, at?: string): Promise<ActiveSession> {
  const session = await findOwnActive(db, userId, sessionId)
  // Never before the start: a pause can't remove reading that hadn't begun
  const pausedAt = new Date(Math.max(tapDate(at).getTime(), session.startedAt.getTime()))
  if (!session.pausedAt) await db.update(readingSessions).set({ pausedAt }).where(eq(readingSessions.id, session.id))
  return (await getActiveSession(db, userId))!
}

/** Resumes a paused timer, adding the pause to the time that doesn't count. */
export async function resumeSession(db: Db, userId: string, sessionId: string, at?: string): Promise<ActiveSession> {
  const session = await findOwnActive(db, userId, sessionId)
  if (session.pausedAt) {
    const paused = Math.round((tapDate(at).getTime() - session.pausedAt.getTime()) / 1000)
    await db
      .update(readingSessions)
      .set({ pausedAt: null, pausedSeconds: session.pausedSeconds + Math.max(0, paused) })
      .where(eq(readingSessions.id, session.id))
  }
  return (await getActiveSession(db, userId))!
}

/** Stops the timer at the page the reader reached and moves their bookmark there. */
export async function finishSession(db: Db, userId: string, sessionId: string, endPage: number): Promise<BookReading> {
  const session = await findOwnActive(db, userId, sessionId)
  const [book] = await db
    .select({ totalPages: sql<number | null>`coalesce(${userBooks.totalPages}, ${books.pageCount})` })
    .from(books)
    .leftJoin(userBooks, and(eq(userBooks.userId, userId), eq(userBooks.bookId, books.id)))
    .where(eq(books.id, session.bookId))

  if (endPage < session.startPage) {
    throw new ApiError(400, 'validation_error', `Ти почав(-ла) зі сторінки ${session.startPage}`, { endPage: 'Менше за сторінку початку' })
  }
  if (book?.totalPages && endPage > book.totalPages) {
    throw new ApiError(400, 'validation_error', `У книзі лише ${book.totalPages} сторінок`, { endPage: 'Більше, ніж сторінок у книзі' })
  }

  // Finished while paused: reading stopped when the pause began
  const stoppedAt = session.pausedAt?.getTime() ?? Date.now()
  const endedAt = new Date(Math.min(stoppedAt, session.startedAt.getTime() + session.pausedSeconds * 1000 + MAX_SESSION_MS))
  await db.transaction(async (tx) => {
    await tx.update(readingSessions).set({ endedAt, endPage, pausedAt: null }).where(eq(readingSessions.id, session.id))
    await tx
      .update(userBooks)
      .set({ currentPage: endPage, updatedAt: new Date() })
      .where(and(eq(userBooks.userId, userId), eq(userBooks.bookId, session.bookId)))
  })
  return getBookReading(db, userId, session.bookId)
}

/** Throws the running session away (started by mistake): nothing is saved. */
export async function cancelSession(db: Db, userId: string, sessionId: string) {
  const session = await findOwnActive(db, userId, sessionId)
  await db.delete(readingSessions).where(eq(readingSessions.id, session.id))
}

export async function getBookReading(db: Db, userId: string, bookRef: string): Promise<BookReading> {
  const book = await resolveBook(db, bookRef, false)
  const [[entry], rows, active] = await Promise.all([
    db.select().from(userBooks).where(and(eq(userBooks.userId, userId), eq(userBooks.bookId, book.id))),
    db
      .select()
      .from(readingSessions)
      .where(and(eq(readingSessions.userId, userId), eq(readingSessions.bookId, book.id), isNotNull(readingSessions.endedAt)))
      .orderBy(desc(readingSessions.startedAt))
      .limit(500), // shortcut: the diary shows the last 500 sittings, paginate if anyone reads one book that long
    getActiveSession(db, userId),
  ])

  const sessions: ReadingSession[] = rows.map((s) => ({
    id: s.id,
    startedAt: s.startedAt.toISOString(),
    endedAt: s.endedAt!.toISOString(),
    startPage: s.startPage,
    endPage: s.endPage ?? s.startPage,
    minutes: minutesRead(s.startedAt, s.endedAt!, s.pausedSeconds),
  }))
  return {
    status: entry?.status ?? null,
    currentPage: entry?.currentPage ?? 0,
    totalPages: entry?.totalPages ?? book.pageCount,
    pagesPerHour: pagesPerHour(sessions),
    sessions,
    active,
  }
}

/** Throws 400 unless `tz` is a real IANA time zone ("Europe/Kyiv"): it goes into SQL as a parameter. */
export function checkTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return tz
  } catch {
    throw new ApiError(400, 'validation_error', 'Невідомий часовий пояс')
  }
}

/** Calendar of one month in the reader's time zone: minutes and pages per day, and the books read. */
export async function getMonthStats(db: Db, userId: string, month: string, tz: string): Promise<MonthStats> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ApiError(400, 'validation_error', 'Місяць у форматі РРРР-ММ')
  const [year, mon] = month.split('-').map(Number) as [number, number]
  const next = mon === 12 ? `${year + 1}-01` : `${year}-${String(mon + 1).padStart(2, '0')}`

  const rows = await db
    .select({
      day: sql<string>`to_char(${readingSessions.startedAt} at time zone ${tz}, 'YYYY-MM-DD')`,
      minutes: sql<number>`round((extract(epoch from ${readingSessions.endedAt} - ${readingSessions.startedAt}) - ${readingSessions.pausedSeconds}) / 60)`.mapWith(Number),
      pages: sql<number>`${readingSessions.endPage} - ${readingSessions.startPage}`.mapWith(Number),
      book: bookSummaryColumns,
      currentPage: userBooks.currentPage,
      totalPages: sql<number | null>`coalesce(${userBooks.totalPages}, ${books.pageCount})`,
    })
    .from(readingSessions)
    .innerJoin(books, eq(books.id, readingSessions.bookId))
    .leftJoin(userBooks, and(eq(userBooks.userId, userId), eq(userBooks.bookId, readingSessions.bookId)))
    .where(
      and(
        eq(readingSessions.userId, userId),
        isNotNull(readingSessions.endedAt),
        // Month boundaries are midnight in the reader's zone, not in UTC
        sql`${readingSessions.startedAt} >= (${`${month}-01`}::timestamp at time zone ${tz})`,
        sql`${readingSessions.startedAt} < (${`${next}-01`}::timestamp at time zone ${tz})`,
      ),
    )

  const days = new Map<string, { minutes: number; pages: number; byBook: Map<string, number> }>()
  const monthBooks = new Map<string, MonthStats['books'][number]>()
  for (const r of rows) {
    const day = days.get(r.day) ?? { minutes: 0, pages: 0, byBook: new Map() }
    day.minutes += r.minutes
    day.pages += r.pages
    day.byBook.set(r.book.id, (day.byBook.get(r.book.id) ?? 0) + r.minutes + 1) // +1: a 0-minute session still counts
    days.set(r.day, day)

    const book = monthBooks.get(r.book.id) ?? { book: toBookSummary(r.book), minutes: 0, pages: 0, currentPage: r.currentPage, totalPages: r.totalPages }
    book.minutes += r.minutes
    book.pages += r.pages
    monthBooks.set(r.book.id, book)
  }

  return {
    month,
    days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => {
      const topBookId = [...d.byBook].sort((a, b) => b[1] - a[1])[0]![0]
      return { date, minutes: d.minutes, pages: d.pages, book: monthBooks.get(topBookId)!.book }
    }),
    books: [...monthBooks.values()].sort((a, b) => b.minutes - a.minutes),
    totals: {
      minutes: rows.reduce((s, r) => s + r.minutes, 0),
      pages: rows.reduce((s, r) => s + r.pages, 0),
      sessions: rows.length,
    },
  }
}

/** Followed readers whose timer is running right now. */
export async function getReadingNow(db: Db, userId: string): Promise<ReadingNow[]> {
  const followees = db.select({ id: follows.followeeId }).from(follows).where(acceptedFolloweesOf(userId))
  const rows = await db
    .select({ sessionId: readingSessions.id, startedAt: readingSessions.startedAt, pausedSeconds: readingSessions.pausedSeconds, user: userLiteColumns, book: bookSummaryColumns, description: books.description })
    .from(readingSessions)
    .innerJoin(users, eq(users.id, readingSessions.userId))
    .innerJoin(books, eq(books.id, readingSessions.bookId))
    .where(
      and(
        inArray(readingSessions.userId, followees),
        isNull(readingSessions.endedAt),
        isNull(readingSessions.pausedAt), // on pause = not reading right now
        gt(readingSessions.startedAt, new Date(Date.now() - MAX_SESSION_MS)), // forgotten timers don't count as "now"
      ),
    )
    .orderBy(desc(readingSessions.startedAt))
    .limit(20)
  return rows.map((r) => ({
    sessionId: r.sessionId,
    startedAt: r.startedAt.toISOString(),
    pausedSeconds: r.pausedSeconds,
    user: r.user,
    book: toBookSummary(r.book),
    description: r.description ? r.description.slice(0, 280) : null,
  }))
}
