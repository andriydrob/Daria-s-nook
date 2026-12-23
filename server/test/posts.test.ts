import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookDetails, Conversation, FeedItem, MessageThread, Page, Post, PostThread, Profile, Review, UserLite } from '../src/shared/types.js'
import { reports } from '../src/db/schema.js'
import { createTestApp, json, signUp } from './testApp.js'

type Auth = Record<string, string>
type App = Awaited<ReturnType<typeof createTestApp>>['app']

let app: App
let db: Awaited<ReturnType<typeof createTestApp>>['db']
let daria: Auth
let max: Auth
let olha: Auth

beforeEach(async () => {
  ;({ app, db } = await createTestApp())
  daria = (await signUp(app, 'daria')).auth
  max = (await signUp(app, 'max')).auth
  olha = (await signUp(app, 'olha')).auth
})

const get = async <T>(path: string, headers: Auth) => (await (await app.request(`/api${path}`, { headers })).json()) as T
const send = (path: string, body: unknown, auth: Auth, method = 'POST') => app.request(`/api${path}`, { ...json(body, auth), method })
const write = async (body: string, auth: Auth, bookId?: string) => (await (await send('/posts', { body, bookId }, auth)).json()) as Post

describe('posts', () => {
  it('shows friends’ posts together with book news, page by page, without gaps or repeats', async () => {
    await send('/users/max/follow', {}, daria)
    const book = (await (await send('/books', { title: 'Кобзар', authors: ['Тарас Шевченко'], description: null, firstPublishYear: 1840, coverUrl: null }, max)).json()) as BookDetails
    for (let i = 0; i < 15; i++) await write(`max ${i}`, max)
    await send(`/shelf/${book.id}`, { status: 'read' }, max, 'PUT')
    for (let i = 15; i < 25; i++) await write(`max ${i}`, max)
    await write('чужий допис', olha)
    await write('мій допис', daria)

    const first = await get<Page<FeedItem | Post>>('/feed?tab=friends', daria)
    const second = await get<Page<FeedItem | Post>>(`/feed?tab=friends&cursor=${first.nextCursor}`, daria)
    const items = [...first.items, ...second.items]
    expect(second.nextCursor).toBeNull()
    expect(items.map((i) => (i.type === 'post' ? i.body : i.type))).toEqual([
      'мій допис', ...Array.from({ length: 10 }, (_, i) => `max ${24 - i}`), 'finished_reading', ...Array.from({ length: 15 }, (_, i) => `max ${14 - i}`),
    ])
    // The previous app version asks without a tab and must not get posts
    expect((await get<Page<FeedItem>>('/feed', daria)).items.map((i) => i.type)).toEqual(['finished_reading'])
  })

  it('recommends everyone’s posts: books from my shelf and discussions first', async () => {
    const book = (await (await send('/books', { title: 'Кобзар', authors: ['Тарас Шевченко'], description: null, firstPublishYear: 1840, coverUrl: null }, max)).json()) as BookDetails
    await send(`/shelf/${book.id}`, { status: 'reading' }, daria, 'PUT')
    const aboutMine = await write('про Кобзаря', max, book.id)
    const discussed = await write('обговорюємо', olha)
    await write('тихий', olha)
    await send(`/posts/${discussed.id}/replies`, { body: 'так!' }, max)

    const page = await get<Page<Post>>('/feed/for-you', daria)
    expect(page.items.map((p) => p.body)).toEqual(['про Кобзаря', 'обговорюємо', 'тихий'])
    expect(page.items[0]!.book?.title).toBe('Кобзар')
    expect(aboutMine.book?.id).toBe(book.id)
  })

  it('has replies and likes; only the author deletes, with the whole discussion', async () => {
    const post = await write('Що читаєте?', daria)
    const reply = (await (await send(`/posts/${post.id}/replies`, { body: 'Кобзаря' }, max)).json()) as Post
    await send(`/posts/${reply.id}/replies`, { body: 'і я' }, olha) // an answer to a reply joins the same discussion
    await send(`/posts/${post.id}/like`, {}, max)
    await send(`/posts/${post.id}/like`, {}, max)

    const thread = await get<PostThread>(`/posts/${post.id}`, max)
    expect(thread.post).toMatchObject({ likesCount: 1, likedByMe: true, repliesCount: 2 })
    expect(thread.replies.map((r) => r.body)).toEqual(['Кобзаря', 'і я'])
    expect((await get<Page<Post>>('/feed/for-you', max)).items).toHaveLength(1) // replies aren't posts

    expect((await send(`/posts/${post.id}`, {}, max, 'DELETE')).status).toBe(403)
    expect((await send(`/posts/${post.id}`, {}, daria, 'DELETE')).status).toBe(204)
    expect((await app.request(`/api/posts/${reply.id}`, { headers: max })).status).toBe(404)
    expect((await send('/posts', { body: '   ' }, daria)).status).toBe(400)
    expect((await app.request('/api/feed/for-you')).status).toBe(401)
  })

  it('keeps posts of a closed profile for approved followers', async () => {
    await send('/me/settings', { isPrivate: true }, daria, 'PATCH')
    const post = await write('для своїх', daria)
    expect((await get<Page<Post>>('/feed/for-you', max)).items).toHaveLength(0)
    expect((await app.request(`/api/posts/${post.id}`, { headers: max })).status).toBe(404)
    expect((await send(`/posts/${post.id}/replies`, { body: 'привіт' }, max)).status).toBe(404)
    await send('/users/daria/follow', {}, max)
    await send('/me/requests/max', {}, daria)
    expect((await get<Page<Post>>('/feed/for-you', max)).items).toHaveLength(1)
  })
})

describe('photos, bookmarks, forwarding', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('takes only the author’s own uploads and removes the file with the post', async () => {
    const storage = { url: 'https://storage.example', serviceKey: 'key' }
    const { app: withStorage } = await createTestApp({ storage })
    const { auth, userId } = await signUp(withStorage, 'daria')
    const fetchMock = vi.fn(async () => new Response())
    vi.stubGlobal('fetch', fetchMock)
    const publish = (imageUrl: string) => withStorage.request('/api/posts', json({ body: '', imageUrl }, auth))
    expect((await publish('https://evil.example/x.jpg')).status).toBe(400)
    expect((await publish(`${storage.url}/storage/v1/object/public/notes/someone-else/x.jpg`)).status).toBe(400)

    const imageUrl = `${storage.url}/storage/v1/object/public/notes/${userId}/x.jpg`
    const res = await publish(imageUrl)
    expect(res.status).toBe(201)
    const post = (await res.json()) as Post
    expect(post).toMatchObject({ body: '', imageUrl })
    await withStorage.request(`/api/posts/${post.id}`, { method: 'DELETE', headers: auth })
    expect(fetchMock).toHaveBeenCalledWith(`${storage.url}/storage/v1/object/notes/${userId}/x.jpg`, expect.objectContaining({ method: 'DELETE' }))
  })

  it('keeps bookmarks private, last saved first', async () => {
    const first = await write('перший', max)
    const second = await write('другий', max)
    await send(`/posts/${second.id}/save`, {}, daria)
    await send(`/posts/${first.id}/save`, {}, daria)
    const saved = async (auth: Auth) => (await get<Page<Post>>('/feed/saved', auth)).items.map((p) => [p.body, p.savedByMe])
    expect(await saved(daria)).toEqual([['перший', true], ['другий', true]])
    expect(await saved(max)).toEqual([])
    await send(`/posts/${first.id}/save`, {}, daria, 'DELETE')
    expect(await saved(daria)).toEqual([['другий', true]])
  })

  it('forwards a post into a chat, but not past a closed profile', async () => {
    const post = await write('дивіться!', olha)
    await send('/messages/max', { postId: post.id }, daria)
    const seen = async () => (await get<MessageThread>('/messages/daria', max)).messages[0]
    expect(await seen()).toMatchObject({ body: '', post: { id: post.id, body: 'дивіться!' } })
    await send('/me/settings', { isPrivate: true }, olha, 'PATCH')
    expect(await seen()).toMatchObject({ body: '', post: null })
    expect((await send('/messages/olha', { postId: post.id }, daria)).status).toBe(404) // can't forward what you can't see
    await send(`/posts/${post.id}`, {}, olha, 'DELETE')
    expect(await seen()).toMatchObject({ body: '', post: null })
    expect((await send('/messages/daria', { body: ' ' }, max)).status).toBe(400)
  })
})

describe('blocking and reports', () => {
  it('hides two readers from each other everywhere, whoever blocked', async () => {
    const book = (await (await send('/books', { title: 'Кобзар', authors: ['Тарас Шевченко'], description: null, firstPublishYear: 1840, coverUrl: null }, max)).json()) as BookDetails
    await send(`/books/${book.id}/review`, { body: 'рецензія max' }, max, 'PUT')
    await send('/users/max/follow', {}, daria)
    await send('/users/daria/follow', {}, max)
    await send('/messages/daria', { body: 'Привіт!' }, max)
    const byMax = await write('допис max', max)
    const byDaria = await write('допис daria', daria)
    const byOlha = await write('допис olha', olha)
    const maxReply = (await (await send(`/posts/${byOlha.id}/replies`, { body: 'відповідь max' }, max)).json()) as Post
    const maxUnderDaria = (await (await send(`/posts/${byDaria.id}/replies`, { body: 'під дописом daria' }, max)).json()) as Post

    expect((await send('/users/max/block', {}, daria)).status).toBe(204)

    for (const [me, other, theirPost] of [[daria, 'max', byMax], [max, 'daria', byDaria]] as const) {
      expect((await get<Page<Post>>('/feed/for-you', me)).items.map((p) => p.user.username)).not.toContain(other)
      expect((await get<Page<Post>>('/feed?tab=friends', me)).items.map((p) => p.user.username)).not.toContain(other)
      expect((await app.request(`/api/posts/${theirPost.id}`, { headers: me })).status).toBe(404)
      expect(await get<UserLite[]>(`/users?q=${other}`, me)).toEqual([])
      expect(await get<Conversation[]>('/messages', me)).toEqual([])
      expect((await send(`/messages/${other}`, { body: 'агов' }, me)).status).toBeGreaterThanOrEqual(403)
      expect((await send(`/users/${other}/follow`, {}, me)).status).toBeGreaterThanOrEqual(403)
    }
    expect(await get<Review[]>(`/books/${book.id}/reviews`, daria)).toEqual([])
    expect((await get<PostThread>(`/posts/${byOlha.id}`, daria)).replies).toEqual([])
    expect((await send(`/posts/${maxReply.id}/like`, {}, daria)).status).toBe(404)
    expect((await get<PostThread>(`/posts/${byOlha.id}`, olha)).replies).toHaveLength(1) // others still see it
    expect((await send(`/posts/${maxUnderDaria.id}`, {}, max, 'DELETE')).status).toBe(204) // your own words stay yours to delete

    // The blocked one gets "no such reader"; the one who blocked sees whom to unblock
    expect((await app.request('/api/users/daria', { headers: max })).status).toBe(404)
    expect((await app.request('/api/messages/daria', { headers: max })).status).toBe(404)
    expect(await get<Profile>('/users/max', daria)).toMatchObject({ isBlocked: true, canSeeShelves: false, isFollowing: false })
    expect((await app.request('/api/users/max/shelf', { headers: daria })).status).toBe(403)
    expect(await get<MessageThread>('/messages/max', daria)).toMatchObject({ status: 'blocked', messages: [] })
    expect((await get<UserLite[]>('/me/blocks', daria)).map((u) => u.username)).toEqual(['max'])
    expect(await get<UserLite[]>('/me/blocks', max)).toEqual([])

    await send('/users/daria/block', {}, max, 'DELETE') // can't lift someone else's block
    expect((await app.request('/api/users/daria', { headers: max })).status).toBe(404)
    await send('/users/max/block', {}, daria, 'DELETE')
    expect(await get<Profile>('/users/daria', max)).toMatchObject({ isBlocked: false, isFollowing: false })
    expect(await get<Conversation[]>('/messages', daria)).toHaveLength(1)
    expect((await send('/users/daria/block', {}, daria)).status).toBe(400)
  })

  it('stores a report with a copy of the post, once per complaint', async () => {
    const post = await write('купи дешево', max)
    expect((await send('/reports', { postId: post.id, reason: 'spam' }, daria)).status).toBe(204)
    expect((await send('/reports', { postId: post.id, reason: 'abuse', details: 'ще й лається' }, daria)).status).toBe(204)
    expect((await send('/reports', { username: 'max', reason: 'other' }, daria)).status).toBe(204)
    await send(`/posts/${post.id}`, {}, max, 'DELETE')
    const rows = await db.select().from(reports)
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.postBody)).toMatchObject({ postId: null, postBody: 'купи дешево', reason: 'abuse', details: 'ще й лається' })
    expect((await send('/reports', { reason: 'spam' }, daria)).status).toBe(400)
    expect((await send('/reports', { username: 'daria', reason: 'spam' }, daria)).status).toBe(400)
  })
})

describe('messages', () => {
  const chats = (auth: Auth) => get<Conversation[]>('/messages', auth)

  it('starts with one message as a request; accepting opens the chat', async () => {
    expect((await send('/messages/max', { body: 'Привіт!' }, daria)).status).toBe(201)
    expect((await send('/messages/max', { body: 'Агов?' }, daria)).status).toBe(409)
    expect(await chats(max)).toMatchObject([{ user: { username: 'daria' }, status: 'incoming', unread: true, lastMessage: { body: 'Привіт!', mine: false } }])
    expect(await chats(daria)).toMatchObject([{ status: 'outgoing', unread: false }])

    expect((await send('/messages/max/request', {}, daria)).status).toBe(404) // the sender can't accept it themselves
    expect((await send('/messages/daria/request', {}, max)).status).toBe(204)
    expect((await send('/messages/max', { body: 'Дякую!' }, daria)).status).toBe(201)
    const thread = await get<MessageThread>('/messages/daria', max)
    expect(thread).toMatchObject({ status: 'accepted', messages: [{ body: 'Привіт!', mine: false }, { body: 'Дякую!', mine: false }] })
    expect((await chats(max))[0]!.unread).toBe(false) // opened = read
    expect(await chats(olha)).toEqual([]) // nobody else sees it
    expect(await get<MessageThread>('/messages/daria', olha)).toMatchObject({ status: 'none', messages: [] })
    expect((await send('/messages/max', { body: 'я' }, max)).status).toBe(400)
  })

  it('tells the sender when a message is read, but not that a request was opened', async () => {
    const mine = async () => (await get<MessageThread>('/messages/max', daria)).messages.map((m) => m.read)
    await send('/messages/max', { body: 'Привіт!' }, daria)
    await get('/messages/daria', max)
    expect(await mine()).toEqual([false])
    await send('/messages/daria/request', {}, max)
    expect(await mine()).toEqual([true])
    await send('/messages/max', { body: 'Як справи?' }, daria)
    expect(await mine()).toEqual([true, false])
    expect((await chats(daria))[0]!.lastMessage.read).toBe(false)
    await get('/messages/daria', max)
    expect(await mine()).toEqual([true, true])
    expect((await chats(daria))[0]!.lastMessage.read).toBe(true)
  })

  it('stores a message once when the app sends it again', async () => {
    const message = { id: '3f0c1c0e-6d5b-4a55-9b1e-0a8f6f1d2c3b', body: 'Привіт!' }
    expect((await send('/messages/max', message, daria)).status).toBe(201)
    expect((await send('/messages/max', message, daria)).status).toBe(201)
    expect((await get<MessageThread>('/messages/max', daria)).messages).toHaveLength(1)
  })

  it('hides a declined request without telling the sender; answering later opens the chat', async () => {
    await send('/messages/max', { body: 'Привіт!' }, daria)
    await send('/messages/daria/request', {}, max, 'DELETE')
    expect(await chats(max)).toEqual([])
    expect(await get<MessageThread>('/messages/daria', max)).toMatchObject({ status: 'none', messages: [] })
    expect((await get<MessageThread>('/messages/max', daria)).status).toBe('outgoing')
    expect((await send('/messages/max', { body: 'Агов?' }, daria)).status).toBe(409)

    expect((await send('/messages/daria', { body: 'Передумав' }, max)).status).toBe(201)
    expect((await get<MessageThread>('/messages/max', daria)).status).toBe('accepted')
  })
})
