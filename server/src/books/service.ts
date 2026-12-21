import { and, avg, count, desc, eq, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { books, userBooks } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import type { BookInput } from '../shared/schemas.js'
import type { BookDetails, BookSummary, ShelfEntry } from '../shared/types.js'
import type { StorageConfig } from '../uploads/storage.js'
import { isOwnUpload } from '../uploads/storage.js'
import { fetchGutenbergSummary, gutenbergPageUrl } from './gutenberg.js'
import type { SearchHit } from './googleBooks.js'
import { fetchGoogleVolume, googleBooksPageUrl, isVolumeId, searchGoogleBooks, toIsbn13 } from './googleBooks.js'
import { fetchOpenLibraryWork, findOpenLibraryWorkByIsbn, isWorkId, openLibraryPageUrl } from './openLibrary.js'

export type BookRow = typeof books.$inferSelect

/** Which outside APIs a request may call: false in tests and for read-only lookups. */
export type External = false | { googleBooksKey: string | null }

export const toBookSummary = (b: Pick<BookRow, 'id' | 'source' | 'title' | 'authors' | 'coverUrl' | 'firstPublishYear'>): BookSummary => ({
  id: b.id,
  source: b.source,
  title: b.title,
  authors: b.authors,
  coverUrl: b.coverUrl,
  firstPublishYear: b.firstPublishYear,
})

/** Columns needed for BookSummary, reused in joins (shelf, feed). */
export const bookSummaryColumns = {
  id: books.id,
  source: books.source,
  title: books.title,
  authors: books.authors,
  coverUrl: books.coverUrl,
  firstPublishYear: books.firstPublishYear,
}

export const toShelfEntry = (e: typeof userBooks.$inferSelect): ShelfEntry => ({
  bookId: e.bookId,
  status: e.status,
  rating: e.rating,
  startedAt: e.startedAt,
  finishedAt: e.finishedAt,
  note: e.note,
  currentPage: e.currentPage,
  totalPages: e.totalPages,
  updatedAt: e.updatedAt.toISOString(),
})

/**
 * "war and pea" → "war:* & and:* & pea:*": every word must match, the last ones as prefixes,
 * so results appear while the user is still typing. Only letters/digits survive, so input can't break the query.
 */
export function toPrefixQuery(text: string): string | null {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 8)
  return words?.length ? words.map((w) => `${w}:*`).join(' & ') : null
}

export async function searchLocalBooks(db: Db, text: string, limit = 20): Promise<SearchHit[]> {
  const query = toPrefixQuery(text)
  if (!query) return []
  const tsQuery = sql`to_tsquery('simple', ${query})`
  const rows = await db
    .select({ ...bookSummaryColumns, isbn13: books.isbn13 })
    .from(books)
    .where(sql`${books.search} @@ ${tsQuery}`)
    // Best match first (normalization 2 = divide by document length, so "Alice in Wonderland" beats
    // a long title that merely mentions it); among equals, books people actually shelve come first
    .orderBy(
      desc(sql`ts_rank(${books.search}, ${tsQuery}, 2)`),
      desc(sql`(select count(*) from ${userBooks} where ${userBooks.bookId} = ${books.id})`),
    )
    .limit(limit)
  return rows.map((r) => ({ ...toBookSummary(r), isbn13: r.isbn13 }))
}

// "J. K. Rowling" and "J.K. Rowling", "Harry Potter!" and "harry potter" must compare equal
const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/**
 * Merges result lists in priority order (our DB, then Open Library, then Google Books) without duplicates:
 * a hit is dropped if an earlier one has the same ISBN-13, or the same normalized title and first author.
 */
export function mergeSearchResults(lists: (BookSummary & { isbn13?: string | null })[][]): BookSummary[] {
  const seen = new Set<string>()
  const merged: BookSummary[] = []
  for (const hit of lists.flat()) {
    const keys = [`t:${normalize(hit.title)}|${normalize(hit.authors[0] ?? '')}`]
    if (hit.isbn13) keys.push(`i:${hit.isbn13}`)
    if (keys.some((k) => seen.has(k))) continue
    keys.forEach((k) => seen.add(k))
    const { isbn13: _, ...summary } = hit
    merged.push(summary)
  }
  return merged
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Finds a book by our uuid, or by "ol-<workId>" / "gb-<volumeId>" for Open Library / Google Books hits.
 * An outside book is saved to our table the first time someone opens it (we keep only books people use).
 */
export async function resolveBook(db: Db, ref: string, external: External): Promise<BookRow> {
  const notFound = new ApiError(404, 'book_not_found', 'Такої книги не знайшлося')

  if (UUID.test(ref)) {
    const [book] = await db.select().from(books).where(eq(books.id, ref))
    if (!book) throw notFound
    return book
  }

  const externalId = ref.slice(3)
  const source = ref.startsWith('ol-') && isWorkId(externalId) ? 'openlibrary' : ref.startsWith('gb-') && isVolumeId(externalId) ? 'google' : null
  if (!source) throw notFound

  const [saved] = await db.select().from(books).where(and(eq(books.source, source), eq(books.externalId, externalId)))
  if (saved) return saved
  if (!external || (source === 'google' && !external.googleBooksKey)) throw notFound

  const data = await (source === 'google' ? fetchGoogleVolume(externalId, external.googleBooksKey!) : fetchOpenLibraryWork(externalId)).catch(() => {
    throw new ApiError(502, 'source_unavailable', `${source === 'google' ? 'Google Books' : 'Open Library'} зараз не відповідає. Спробуй трохи згодом`)
  })
  // The same edition may already be here from another source: reuse it, so shelves and reviews stay on one book
  if (data.isbn13) {
    const [sameEdition] = await db.select().from(books).where(eq(books.isbn13, data.isbn13)).limit(1)
    if (sameEdition) return sameEdition
  }
  // onConflictDoUpdate: if two people open the same new book at once, both get the same row
  const [book] = await db
    .insert(books)
    .values(data)
    .onConflictDoUpdate({ target: [books.source, books.externalId], set: { title: sql`excluded.title` } })
    .returning()
  return book!
}

/** A scanned barcode: our DB first, then Open Library, then Google Books. The found book is saved like any opened book. */
export async function findBookByIsbn(db: Db, raw: string, external: External): Promise<BookRow> {
  const isbn13 = toIsbn13(raw)
  if (!isbn13) throw new ApiError(400, 'validation_error', 'Це не схоже на ISBN')
  const [local] = await db.select().from(books).where(eq(books.isbn13, isbn13)).limit(1)
  if (local) return local

  const notFound = new ApiError(404, 'book_not_found', 'Книги з таким ISBN не знайшлося')
  if (!external) throw notFound
  const workId = await findOpenLibraryWorkByIsbn(isbn13).catch(() => null)
  if (workId) return resolveBook(db, `ol-${workId}`, external)
  const volume = external.googleBooksKey ? (await searchGoogleBooks(`isbn:${isbn13}`, external.googleBooksKey).catch(() => []))[0] : undefined
  if (volume) return resolveBook(db, volume.id, external)
  throw notFound
}

/**
 * Gutenberg's catalog has no descriptions: fetch a summary from Gutendex once and remember it.
 * Gutendex can take many seconds, so this has its own endpoint and never delays the book page.
 */
export async function ensureDescription(db: Db, book: BookRow, externalApis: boolean): Promise<string | null> {
  if (book.description !== null || book.source !== 'gutenberg' || !book.externalId || !externalApis) return book.description
  try {
    const summary = await fetchGutenbergSummary(book.externalId)
    await db.update(books).set({ description: summary }).where(eq(books.id, book.id))
    return summary
  } catch {
    return null // API down: show the page without a description, try again next time
  }
}

export async function getBookDetails(db: Db, book: BookRow, userId: string | undefined): Promise<BookDetails> {
  const [[stats], [mine]] = await Promise.all([
    db
      .select({ average: avg(userBooks.rating), ratings: count(userBooks.rating), readers: count() })
      .from(userBooks)
      .where(eq(userBooks.bookId, book.id)),
    userId ? db.select().from(userBooks).where(and(eq(userBooks.bookId, book.id), eq(userBooks.userId, userId))) : [],
  ])

  const pageUrls = { gutenberg: gutenbergPageUrl, openlibrary: openLibraryPageUrl, google: googleBooksPageUrl, user: null }
  const sourceUrl = book.externalId ? (pageUrls[book.source]?.(book.externalId) ?? null) : null

  return {
    ...toBookSummary(book),
    description: book.description || null,
    subjects: book.subjects,
    language: book.language,
    pageCount: book.pageCount,
    isbn13: book.isbn13,
    publisher: book.publisher,
    sourceUrl,
    averageRating: stats?.average ? Math.round(Number(stats.average) * 10) / 10 : null,
    ratingsCount: stats?.ratings ?? 0,
    readersCount: stats?.readers ?? 0,
    createdByMe: !!userId && book.createdBy === userId,
    myShelf: mine ? toShelfEntry(mine) : null,
  }
}

function checkCover(input: BookInput, userId: string, storage: StorageConfig | null) {
  // Only covers uploaded by this user to our storage: no hotlinking of arbitrary (tracking) images
  if (input.coverUrl && !isOwnUpload(storage, 'covers', userId, input.coverUrl)) {
    throw new ApiError(400, 'validation_error', 'Обкладинку треба завантажити через застосунок', { coverUrl: 'Невірне посилання' })
  }
}

export async function createUserBook(db: Db, userId: string, input: BookInput, storage: StorageConfig | null): Promise<BookRow> {
  checkCover(input, userId, storage)
  const [book] = await db
    .insert(books)
    .values({ ...input, source: 'user', createdBy: userId, description: input.description ?? '' })
    .returning()
  return book!
}

export async function updateUserBook(db: Db, userId: string, bookId: string, input: BookInput, storage: StorageConfig | null): Promise<BookRow> {
  const book = await resolveBook(db, bookId, false)
  // Owner check: only the person who added a book can edit it; catalog books are read-only
  if (book.source !== 'user' || book.createdBy !== userId) {
    throw new ApiError(403, 'forbidden', 'Редагувати можна лише книги, які ти додав(-ла) сам(-а)')
  }
  checkCover(input, userId, storage)
  const [updated] = await db
    .update(books)
    .set({ ...input, description: input.description ?? '' })
    .where(eq(books.id, book.id))
    .returning()
  return updated!
}
