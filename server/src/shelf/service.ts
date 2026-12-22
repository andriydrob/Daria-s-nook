import { and, asc, desc, eq, ne, sql } from 'drizzle-orm'
import type { External } from '../books/service.js'
import { bookSummaryColumns, resolveBook, toBookSummary, toPrefixQuery, toShelfEntry } from '../books/service.js'
import type { Db } from '../db/client.js'
import { activities, books, userBooks } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import { notifyFollowers } from '../push/notify.js'
import type { PushConfig } from '../push/send.js'
import type { ShelfEntryInput } from '../shared/schemas.js'
import type { ActivityType, ShelfEntry, ShelfItem, ShelfStatus } from '../shared/types.js'

// The same "ol-…" / "gb-…" ids that search results (books/openLibrary.ts, googleBooks.ts) use
const catalogRef = (source: string, externalId: string | null) =>
  !externalId ? null : source === 'openlibrary' ? `ol-${externalId}` : source === 'google' ? `gb-${externalId}` : null

const activityFor: Record<ShelfStatus, ActivityType> = {
  want_to_read: 'want_to_read',
  reading: 'started_reading',
  read: 'finished_reading',
}

const today = () => new Date().toISOString().slice(0, 10)

/**
 * Adds a book to the user's shelf or updates the entry (one entry per user+book, enforced by a unique index).
 * Field rules: `undefined` keeps the current value, `null` clears it.
 * Dates fill themselves in: "reading" sets startedAt, "read" sets finishedAt, unless the user gave them.
 * Writes a feed activity when the status or rating changes. Everything runs in one transaction.
 */
export async function upsertShelfEntry(
  db: Db,
  userId: string,
  bookRef: string,
  input: ShelfEntryInput,
  { external = false, push = null }: { external?: External; push?: PushConfig | null } = {},
): Promise<ShelfEntry> {
  const book = await resolveBook(db, bookRef, external)

  const { entry, news } = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(userBooks)
      .where(and(eq(userBooks.userId, userId), eq(userBooks.bookId, book.id)))

    const { status } = input
    const startedAt = input.startedAt !== undefined ? input.startedAt : (existing?.startedAt ?? (status === 'reading' ? today() : null))
    const finishedAt =
      input.finishedAt !== undefined
        ? input.finishedAt
        : status === 'read'
          ? (existing?.finishedAt ?? today())
          : null // moved back to "reading"/"want to read": the old finish date no longer applies
    const rating = input.rating !== undefined ? input.rating : (existing?.rating ?? null)
    const note = input.note !== undefined ? input.note || null : (existing?.note ?? null)
    const totalPages = input.totalPages !== undefined ? input.totalPages : (existing?.totalPages ?? null)
    const pagesInBook = totalPages ?? book.pageCount
    // Marking a book as read moves the bookmark to the last page, so progress shows 100%
    const finishedNow = status === 'read' && existing?.status !== 'read'
    const currentPage =
      input.currentPage !== undefined ? input.currentPage : finishedNow && pagesInBook ? pagesInBook : (existing?.currentPage ?? null)
    if (currentPage !== null && pagesInBook && currentPage > pagesInBook) {
      throw new ApiError(400, 'validation_error', `У книзі лише ${pagesInBook} сторінок`, { currentPage: 'Більше, ніж сторінок у книзі' })
    }

    // The schema checks the dates in the request; this checks them together with dates already saved
    if (startedAt && finishedAt && finishedAt < startedAt) {
      throw new ApiError(400, 'validation_error', 'Дата завершення не може бути раніше за початок', {
        finishedAt: 'Раніше за дату початку',
      })
    }

    const values = { status, rating, startedAt, finishedAt, note, currentPage, totalPages, updatedAt: new Date() }
    const [entry] = await tx
      .insert(userBooks)
      .values({ userId, bookId: book.id, ...values })
      .onConflictDoUpdate({ target: [userBooks.userId, userBooks.bookId], set: values })
      .returning()

    const statusChanged = existing?.status !== status
    const ratingChanged = rating !== null && rating !== existing?.rating
    if (statusChanged) {
      // "Finished and rated 5" is one feed item, not two
      await tx.insert(activities).values({ userId, bookId: book.id, type: activityFor[status], rating: status === 'read' ? rating : null })
    } else if (ratingChanged) {
      await tx.insert(activities).values({ userId, bookId: book.id, type: 'rated', rating })
    }

    // Friends hear about starting and finishing a book; "want to read" and ratings stay in the feed only
    const news = statusChanged && status === 'reading' ? 'started' : statusChanged && status === 'read' ? 'finished' : null
    return { entry: toShelfEntry(entry!), news } as const
  })
  // After the commit, so followers never hear about a change that was rolled back
  if (news) await notifyFollowers(db, push, userId, book.id, news)
  return entry
}

export async function removeFromShelf(db: Db, userId: string, bookId: string) {
  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(userBooks)
      .where(and(eq(userBooks.userId, userId), eq(userBooks.bookId, bookId)))
      .returning({ id: userBooks.id })
    if (!deleted.length) throw new ApiError(404, 'not_on_shelf', 'Цієї книги немає на твоїй полиці')
    // An accidental add shouldn't stay in friends' feeds; reviews are separate and stay
    await tx.delete(activities).where(and(eq(activities.userId, userId), eq(activities.bookId, bookId), ne(activities.type, 'reviewed')))
  })
}

export type ShelfSort = 'recent' | 'title' | 'author' | 'rating'
const SORTS = new Set<string>(['recent', 'title', 'author', 'rating'])
export const parseSort = (value: string | undefined): ShelfSort => (value && SORTS.has(value) ? (value as ShelfSort) : 'recent')

const orderBy = {
  recent: [desc(userBooks.updatedAt)],
  title: [asc(sql`lower(${books.title})`)],
  author: [asc(sql`lower(${books.authors}[1])`), asc(sql`lower(${books.title})`)],
  rating: [sql`${userBooks.rating} desc nulls last`, desc(userBooks.updatedAt)],
}

// shortcut: no pagination, personal shelves are small; add a cursor if someone shelves thousands of books
export async function listShelf(
  db: Db,
  userId: string,
  options: { status?: ShelfStatus; sort?: ShelfSort; q?: string } = {},
): Promise<ShelfItem[]> {
  const query = options.q ? toPrefixQuery(options.q) : null
  const rows = await db
    .select({ entry: userBooks, book: bookSummaryColumns, externalId: books.externalId })
    .from(userBooks)
    .innerJoin(books, eq(books.id, userBooks.bookId))
    .where(
      and(
        eq(userBooks.userId, userId),
        options.status ? eq(userBooks.status, options.status) : undefined,
        query ? sql`${books.search} @@ to_tsquery('simple', ${query})` : undefined,
      ),
    )
    .orderBy(...orderBy[options.sort ?? 'recent'])
    .limit(1000)

  return rows.map((r) => ({ ...toShelfEntry(r.entry), book: toBookSummary(r.book), catalogRef: catalogRef(r.book.source, r.externalId) }))
}

const STATUSES = new Set<string>(['want_to_read', 'reading', 'read'])
export const parseStatus = (value: string | undefined): ShelfStatus | undefined =>
  value && STATUSES.has(value) ? (value as ShelfStatus) : undefined
