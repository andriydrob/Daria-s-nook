import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { readingSessions } from '../src/db/schema.js'
import { pagesPerHour, tapDate } from '../src/reading/service.js'
import type { ActiveSession, BookNote, BookDetails, BookReading, MonthStats, ReadingNow, Review, ShelfEntry } from '../src/shared/types.js'
import { createTestApp, json, signUp } from './testApp.js'

type Ctx = Awaited<ReturnType<typeof createTestApp>>
type Auth = Record<string, string>

const send = (method: string, body: unknown, auth: Auth) => ({ ...json(body, auth), method })

describe('pagesPerHour', () => {
  it('ignores sessions under a minute or without pages', () => {
    expect(pagesPerHour([{ startPage: 0, endPage: 9, minutes: 0 }])).toBeNull()
    expect(pagesPerHour([{ startPage: 0, endPage: 30, minutes: 60 }, { startPage: 30, endPage: 30, minutes: 20 }, { startPage: 30, endPage: 60, minutes: 30 }])).toBe(40)
  })
})

describe('reading sessions', () => {
  let app: Ctx['app']
  let db: Ctx['db']
  let daria: Auth

  beforeEach(async () => {
    ;({ app, db } = await createTestApp())
    daria = (await signUp(app, 'daria')).auth
  })

  const createBook = async (title: string, pageCount: number | null = 200) => {
    const res = await app.request('/api/books', json({ title, authors: ['Ліна Костенко'], description: null, firstPublishYear: 1980, coverUrl: null, pageCount }, daria))
    return (await res.json()) as BookDetails
  }
  const start = (bookId: string, auth = daria) => app.request('/api/reading/sessions', json({ bookId }, auth))
  // Pretend the timer was started `minutes` ago
  const backdate = (id: string, minutes: number) =>
    db.update(readingSessions).set({ startedAt: new Date(Date.now() - minutes * 60_000) }).where(eq(readingSessions.id, id))

  it('runs one timer, moves the book to Reading and the bookmark to the last page', async () => {
    const book = await createBook('Маруся Чурай')
    const res = await start(book.id)
    expect(res.status).toBe(201)
    const session = (await res.json()) as ActiveSession
    expect(session).toMatchObject({ startPage: 0, totalPages: 200, book: { id: book.id } })

    // Same book again: the same timer; another book: refused until this one is stopped
    expect(((await (await start(book.id)).json()) as ActiveSession).id).toBe(session.id)
    expect((await start((await createBook('Берестечко')).id)).status).toBe(409)

    await backdate(session.id, 30)
    const finish = (endPage: number) => app.request(`/api/reading/sessions/${session.id}/finish`, json({ endPage }, daria))
    expect((await finish(201)).status).toBe(400) // more pages than the book has
    const reading = (await (await finish(45)).json()) as BookReading
    expect(reading).toMatchObject({ status: 'reading', currentPage: 45, totalPages: 200, pagesPerHour: 90, active: null })
    expect(reading.sessions).toMatchObject([{ startPage: 0, endPage: 45, minutes: 30 }])

    // The next sitting starts where the last one ended, and can't end before it
    const next = (await (await start(book.id)).json()) as ActiveSession
    expect(next.startPage).toBe(45)
    expect((await app.request(`/api/reading/sessions/${next.id}/finish`, json({ endPage: 10 }, daria))).status).toBe(400)
    expect((await app.request(`/api/reading/sessions/${next.id}`, send('DELETE', {}, daria))).status).toBe(204)
    expect(await (await app.request('/api/reading/active', { headers: daria })).json()).toBeNull()
  })

  it('does not count time on pause as reading', async () => {
    const book = await createBook('Intermezzo')
    const session = (await (await start(book.id)).json()) as ActiveSession
    const call = (action: string) => app.request(`/api/reading/sessions/${session.id}/${action}`, json({}, daria))
    await backdate(session.id, 40)
    const paused = (await (await call('pause')).json()) as ActiveSession
    expect(paused.pausedAt).not.toBeNull()
    // 15 of the 40 minutes were a pause; resuming adds them to pausedSeconds
    await db.update(readingSessions).set({ pausedAt: new Date(Date.now() - 15 * 60_000) }).where(eq(readingSessions.id, session.id))
    expect(await (await call('resume')).json()).toMatchObject({ pausedAt: null, pausedSeconds: 900 })

    // Finished while paused: the time after the pause began doesn't count either
    await call('pause')
    await db.update(readingSessions).set({ pausedAt: new Date(Date.now() - 5 * 60_000) }).where(eq(readingSessions.id, session.id))
    const reading = (await (await app.request(`/api/reading/sessions/${session.id}/finish`, json({ endPage: 20 }, daria))).json()) as BookReading
    expect(reading.sessions[0]!.minutes).toBe(20)
  })

  it('records the moment of the tap, but only within a minute of the request', async () => {
    const book = await createBook('Лісова пісня')
    const tap = new Date(Date.now() - 5_000).toISOString()
    const session = (await (await app.request('/api/reading/sessions', json({ bookId: book.id, at: tap }, daria))).json()) as ActiveSession
    expect(session.startedAt).toBe(tap) // the request "took" 5 s: the timer still starts at the tap

    // Older app versions send no body to pause/resume at all
    const paused = await app.request(`/api/reading/sessions/${session.id}/pause`, { method: 'POST', headers: daria })
    expect(paused.status).toBe(200)

    const now = Date.parse('2026-12-22T12:00:00Z')
    expect(tapDate(new Date(now - 3_000).toISOString(), now).getTime()).toBe(now - 3_000)
    expect(tapDate(new Date(now - 3_600_000).toISOString(), now).getTime()).toBe(now) // an hour ago: not believed
    expect(tapDate(new Date(now + 60_000).toISOString(), now).getTime()).toBe(now) // from the future: neither
    expect(tapDate(undefined, now).getTime()).toBe(now)
  })

  it('keeps private notes per book', async () => {
    const book = await createBook('Записки українського самашедшого')
    const notes = `/api/reading/books/${book.id}/notes`
    expect((await app.request(notes, json({ body: '  ' }, daria))).status).toBe(400) // empty note
    // Photos only from our own storage (uploads are disabled in tests, so any URL is foreign)
    expect((await app.request(notes, json({ imageUrl: 'https://evil.example/x.jpg' }, daria))).status).toBe(400)
    const created = (await (await app.request(notes, json({ body: 'Гарна цитата на с. 12' }, daria))).json()) as BookNote
    expect(created).toMatchObject({ body: 'Гарна цитата на с. 12', imageUrl: null })

    const max = (await signUp(app, 'max')).auth
    expect(await (await app.request(notes, { headers: max })).json()).toEqual([])
    expect((await app.request(`/api/reading/notes/${created.id}`, send('DELETE', {}, max))).status).toBe(404)
    expect((await app.request(`/api/reading/notes/${created.id}`, send('DELETE', {}, daria))).status).toBe(204)
    expect(await (await app.request(notes, { headers: daria })).json()).toEqual([])
  })

  it('caps a forgotten timer and keeps sessions private', async () => {
    const book = await createBook('Сад нетанучих скульптур')
    const session = (await (await start(book.id)).json()) as ActiveSession
    await backdate(session.id, 3 * 24 * 60)
    const reading = (await (await app.request(`/api/reading/sessions/${session.id}/finish`, json({ endPage: 20 }, daria))).json()) as BookReading
    expect(reading.sessions[0]!.minutes).toBe(8 * 60)

    const max = (await signUp(app, 'max')).auth
    expect((await app.request(`/api/reading/books/${book.id}`)).status).toBe(401)
    const theirs = (await (await app.request(`/api/reading/books/${book.id}`, { headers: max })).json()) as BookReading
    expect(theirs.sessions).toEqual([])
  })

  it('builds month stats in the reader time zone and shows friends reading now', async () => {
    const book = await createBook('Неповторність')
    const session = (await (await start(book.id)).json()) as ActiveSession
    await backdate(session.id, 20)
    await app.request(`/api/reading/sessions/${session.id}/finish`, json({ endPage: 10 }, daria))

    const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit' }).format(new Date())
    const stats = (await (await app.request(`/api/reading/month?month=${month}&tz=Europe/Kyiv`, { headers: daria })).json()) as MonthStats
    expect(stats.totals).toEqual({ minutes: 20, pages: 10, sessions: 1 })
    expect(stats.books).toMatchObject([{ book: { id: book.id }, minutes: 20, currentPage: 10, totalPages: 200 }])
    expect(stats.days[0]!.book.id).toBe(book.id)
    expect((await app.request(`/api/reading/month?month=${month}&tz=Mars/Base`, { headers: daria })).status).toBe(400)

    const max = await signUp(app, 'max')
    await app.request('/api/users/daria/follow', json({}, max.auth))
    await start(book.id)
    const now = (await (await app.request('/api/reading/now', { headers: max.auth })).json()) as ReadingNow[]
    expect(now).toMatchObject([{ user: { username: 'daria' }, book: { id: book.id } }])
  })

  it('validates progress on the shelf and fills it when a book is marked read', async () => {
    const book = await createBook('Інкрустації')
    const save = (body: unknown) => app.request(`/api/shelf/${book.id}`, send('PUT', body, daria))
    expect((await save({ status: 'reading', currentPage: 500 })).status).toBe(400)
    expect(((await (await save({ status: 'reading', totalPages: 600, currentPage: 500 })).json()) as ShelfEntry).currentPage).toBe(500)
    expect(((await (await save({ status: 'read' })).json()) as ShelfEntry).currentPage).toBe(600)
  })

  it('stores the spoiler flag on reviews', async () => {
    const book = await createBook('Записки українського самашедшого')
    const res = await app.request(`/api/books/${book.id}/review`, send('PUT', { body: 'Кінцівка неочікувана', spoiler: true }, daria))
    expect(((await res.json()) as Review).spoiler).toBe(true)
  })
})
