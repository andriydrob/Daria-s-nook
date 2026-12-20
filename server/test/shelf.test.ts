import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../src/db/client.js'
import { activities, books, users } from '../src/db/schema.js'
import { listShelf, removeFromShelf, upsertShelfEntry } from '../src/shelf/service.js'
import { createTestApp } from './testApp.js'

const today = new Date().toISOString().slice(0, 10)

describe('shelf service', () => {
  let db: Db
  let userId: string
  let bookId: string

  beforeEach(async () => {
    ;({ db } = (await createTestApp()) as { db: Db })
    const [user] = await db
      .insert(users)
      .values({ email: 'd@example.com', username: 'daria', displayName: 'Daria', passwordHash: 'x' })
      .returning()
    const [book] = await db
      .insert(books)
      .values({ source: 'gutenberg', externalId: '1342', title: 'Pride and Prejudice', authors: ['Jane Austen'] })
      .returning()
    userId = user!.id
    bookId = book!.id
  })

  const feedTypes = async () =>
    (await db.select({ type: activities.type, rating: activities.rating }).from(activities).where(eq(activities.userId, userId)).orderBy(activities.createdAt))

  it('adds a book with a status and writes a feed activity', async () => {
    const entry = await upsertShelfEntry(db, userId, bookId, { status: 'want_to_read' })
    expect(entry).toMatchObject({ bookId, status: 'want_to_read', rating: null, startedAt: null, finishedAt: null })
    expect(await feedTypes()).toEqual([{ type: 'want_to_read', rating: null }])
  })

  it('keeps one entry per book: adding again updates it', async () => {
    await upsertShelfEntry(db, userId, bookId, { status: 'want_to_read' })
    await upsertShelfEntry(db, userId, bookId, { status: 'reading' })
    const shelf = await listShelf(db, userId)
    expect(shelf).toHaveLength(1)
    expect(shelf[0]!.status).toBe('reading')
  })

  it('fills in start and finish dates automatically', async () => {
    const reading = await upsertShelfEntry(db, userId, bookId, { status: 'reading' })
    expect(reading.startedAt).toBe(today)
    const read = await upsertShelfEntry(db, userId, bookId, { status: 'read', rating: 5 })
    expect(read).toMatchObject({ startedAt: today, finishedAt: today, rating: 5 })
  })

  it('writes one "finished" activity with the rating, then "rated" for a later rating change', async () => {
    await upsertShelfEntry(db, userId, bookId, { status: 'read', rating: 4 })
    await upsertShelfEntry(db, userId, bookId, { status: 'read', rating: 5 })
    await upsertShelfEntry(db, userId, bookId, { status: 'read', note: 'Перечитаю взимку' }) // no change in status/rating
    expect(await feedTypes()).toEqual([
      { type: 'finished_reading', rating: 4 },
      { type: 'rated', rating: 5 },
    ])
  })

  it('distinguishes "not sent" (keep) from null (clear)', async () => {
    await upsertShelfEntry(db, userId, bookId, { status: 'read', rating: 3, note: 'Гарна' })
    const kept = await upsertShelfEntry(db, userId, bookId, { status: 'read' })
    expect(kept).toMatchObject({ rating: 3, note: 'Гарна' })
    const cleared = await upsertShelfEntry(db, userId, bookId, { status: 'read', rating: null, note: null })
    expect(cleared).toMatchObject({ rating: null, note: null })
  })

  it('rejects a finish date before the saved start date', async () => {
    await upsertShelfEntry(db, userId, bookId, { status: 'reading', startedAt: '2026-05-10' })
    await expect(upsertShelfEntry(db, userId, bookId, { status: 'read', finishedAt: '2026-05-01' })).rejects.toMatchObject({ status: 400 })
  })

  it('returns 404 for an unknown book', async () => {
    await expect(upsertShelfEntry(db, userId, '00000000-0000-0000-0000-000000000000', { status: 'read' })).rejects.toMatchObject({ status: 404 })
  })

  it('removes a book and its shelf activities', async () => {
    await upsertShelfEntry(db, userId, bookId, { status: 'reading' })
    await removeFromShelf(db, userId, bookId)
    expect(await listShelf(db, userId)).toEqual([])
    expect(await feedTypes()).toEqual([])
    await expect(removeFromShelf(db, userId, bookId)).rejects.toMatchObject({ status: 404 })
  })

  it('filters by status and searches inside the shelf', async () => {
    const [other] = await db.insert(books).values({ source: 'user', title: 'Тигролови', authors: ['Іван Багряний'] }).returning()
    await upsertShelfEntry(db, userId, bookId, { status: 'read' })
    await upsertShelfEntry(db, userId, other!.id, { status: 'reading' })

    expect((await listShelf(db, userId, { status: 'reading' })).map((i) => i.book.title)).toEqual(['Тигролови'])
    expect((await listShelf(db, userId, { q: 'багр' })).map((i) => i.book.title)).toEqual(['Тигролови'])
    expect((await listShelf(db, userId, { sort: 'title' })).map((i) => i.book.title)).toEqual(['Pride and Prejudice', 'Тигролови'])
  })
})
