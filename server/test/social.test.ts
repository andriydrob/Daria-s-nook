import { beforeEach, describe, expect, it } from 'vitest'
import type { BookDetails, BookSummary, FeedItem, Page, Profile, Review, ShelfItem, UserLite } from '../src/shared/types.js'
import { createTestApp, json, signUp } from './testApp.js'

type App = Awaited<ReturnType<typeof createTestApp>>['app']
type Auth = Record<string, string>

const send = (method: string, body: unknown, auth: Auth) => ({ ...json(body, auth), method })

describe('books, shelves, follows, feed, reviews', () => {
  let app: App
  let daria: Auth
  let max: Auth

  beforeEach(async () => {
    ;({ app } = await createTestApp())
    daria = (await signUp(app, 'daria')).auth
    max = (await signUp(app, 'max')).auth
  })

  const createBook = async (auth: Auth, title = 'Лісова пісня') => {
    const res = await app.request('/api/books', json({ title, authors: ['Леся Українка'], description: null, firstPublishYear: 1911, coverUrl: null }, auth))
    expect(res.status).toBe(201)
    return (await res.json()) as BookDetails
  }

  it('lets a user add their own book, find it in search, and only the author edit it', async () => {
    const book = await createBook(daria)
    expect(book).toMatchObject({ source: 'user', createdByMe: true })

    const found = (await (await app.request('/api/books/search?q=лісова пі')).json()) as BookSummary[]
    expect(found.map((b) => b.id)).toEqual([book.id])

    const edit = { title: 'Лісова пісня (драма-феєрія)', authors: ['Леся Українка'], description: 'Мавка', firstPublishYear: 1911, coverUrl: null }
    expect((await app.request(`/api/books/${book.id}`, send('PUT', edit, max))).status).toBe(403)
    expect((await app.request(`/api/books/${book.id}`, send('PUT', edit, daria))).status).toBe(200)

    // Covers must come from our own storage, not arbitrary URLs
    const hotlink = await app.request('/api/books', json({ ...edit, coverUrl: 'https://evil.example/pixel.png' }, daria))
    expect(hotlink.status).toBe(400)
  })

  it('requires sign-in to change data', async () => {
    const book = await createBook(daria)
    expect((await app.request(`/api/shelf/${book.id}`, send('PUT', { status: 'read' }, {}))).status).toBe(401)
    expect((await app.request('/api/feed')).status).toBe(401)
  })

  it('shows book stats and hides private notes on public shelves', async () => {
    const book = await createBook(daria)
    await app.request(`/api/shelf/${book.id}`, send('PUT', { status: 'read', rating: 5, note: 'секрет' }, daria))
    await app.request(`/api/shelf/${book.id}`, send('PUT', { status: 'read', rating: 4 }, max))

    const details = (await (await app.request(`/api/books/${book.id}`, { headers: daria })).json()) as BookDetails
    expect(details).toMatchObject({ averageRating: 4.5, ratingsCount: 2, readersCount: 2, myShelf: { rating: 5, note: 'секрет' } })

    const mine = (await (await app.request('/api/shelf', { headers: daria })).json()) as ShelfItem[]
    expect(mine[0]!.note).toBe('секрет')
    const publicShelf = (await (await app.request('/api/users/daria/shelf')).json()) as ShelfItem[]
    expect(publicShelf[0]!.note).toBeNull()

    const profile = (await (await app.request('/api/users/daria')).json()) as Profile
    expect(profile.stats).toEqual({ read: 1, readThisYear: 1, reading: 0, wantToRead: 0 })
  })

  it('follows, lists followers and builds a paginated feed', async () => {
    expect((await app.request('/api/users/max/follow', { method: 'POST', headers: daria })).status).toBe(204)
    expect((await app.request('/api/users/max/follow', { method: 'POST', headers: daria })).status).toBe(204) // idempotent
    expect((await app.request('/api/users/daria/follow', { method: 'POST', headers: daria })).status).toBe(400) // not self

    const followers = (await (await app.request('/api/users/max/followers')).json()) as UserLite[]
    expect(followers.map((u) => u.username)).toEqual(['daria'])
    const profile = (await (await app.request('/api/users/max', { headers: daria })).json()) as Profile
    expect(profile).toMatchObject({ isFollowing: true, followersCount: 1, isMe: false })

    // 25 activities from max → pages of 20 + 5, newest first, no duplicates
    for (let i = 0; i < 25; i++) {
      const book = await createBook(max, `Книга ${i}`)
      await app.request(`/api/shelf/${book.id}`, send('PUT', { status: 'want_to_read' }, max))
    }
    const first = (await (await app.request('/api/feed', { headers: daria })).json()) as Page<FeedItem>
    expect(first.items).toHaveLength(20)
    expect(first.items[0]!.book.title).toBe('Книга 24')
    const second = (await (await app.request(`/api/feed?cursor=${first.nextCursor}`, { headers: daria })).json()) as Page<FeedItem>
    expect(second.items).toHaveLength(5)
    expect(second.nextCursor).toBeNull()
    expect(new Set([...first.items, ...second.items].map((i) => i.id)).size).toBe(25)

    // Only followed people appear: max doesn't follow daria, so his feed is empty
    const maxFeed = (await (await app.request('/api/feed', { headers: max })).json()) as Page<FeedItem>
    expect(maxFeed.items).toEqual([])

    await app.request('/api/users/max/follow', { method: 'DELETE', headers: daria })
    const after = (await (await app.request('/api/feed', { headers: daria })).json()) as Page<FeedItem>
    expect(after.items).toEqual([])
  })

  it('writes one review per book, with likes from other readers only', async () => {
    const book = await createBook(daria)
    await app.request(`/api/shelf/${book.id}`, send('PUT', { status: 'read', rating: 5 }, daria))

    const created = await app.request(`/api/books/${book.id}/review`, send('PUT', { body: 'Чарівна!' }, daria))
    expect(created.status).toBe(200)
    const review = (await created.json()) as Review
    expect(review).toMatchObject({ body: 'Чарівна!', rating: 5, likesCount: 0, user: { username: 'daria' } })

    await app.request(`/api/books/${book.id}/review`, send('PUT', { body: 'Чарівна! Перечитала.' }, daria)) // edit, not a second review
    expect((await app.request(`/api/reviews/${review.id}/like`, { method: 'POST', headers: daria })).status).toBe(400)
    expect((await app.request(`/api/reviews/${review.id}/like`, { method: 'POST', headers: max })).status).toBe(204)

    const list = (await (await app.request(`/api/books/${book.id}/reviews`, { headers: max })).json()) as Review[]
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ body: 'Чарівна! Перечитала.', likesCount: 1, likedByMe: true })

    // max can't delete daria's review: the DELETE only touches max's own (non-existent) one
    expect((await app.request(`/api/books/${book.id}/review`, { method: 'DELETE', headers: max })).status).toBe(404)
    expect((await app.request(`/api/books/${book.id}/review`, { method: 'DELETE', headers: daria })).status).toBe(204)
  })

  it('deletes the account and everything that belongs to it after a password check', async () => {
    const book = await createBook(daria)
    await app.request(`/api/shelf/${book.id}`, send('PUT', { status: 'read' }, daria))
    await app.request('/api/users/max/follow', { method: 'POST', headers: daria })

    expect((await app.request('/api/me', send('DELETE', { password: 'wrong' }, daria))).status).toBe(403)
    expect((await app.request('/api/me', send('DELETE', { password: 'cozy-reading-42' }, daria))).status).toBe(204)

    expect((await app.request('/api/users/daria')).status).toBe(404)
    expect(((await (await app.request('/api/users/max')).json()) as Profile).followersCount).toBe(0)
    // The book stays for others, just without an owner
    expect((await app.request(`/api/books/${book.id}`)).status).toBe(200)
    // Old access token no longer maps to a user
    expect((await app.request('/api/me', { headers: daria })).status).toBe(401)
  })
})
