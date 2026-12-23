import { beforeEach, describe, expect, it } from 'vitest'
import type { BookDetails, Conversation, FeedItem, MessageThread, Page, Post, PostThread } from '../src/shared/types.js'
import { createTestApp, json, signUp } from './testApp.js'

type Auth = Record<string, string>
type App = Awaited<ReturnType<typeof createTestApp>>['app']

let app: App
let daria: Auth
let max: Auth
let olha: Auth

beforeEach(async () => {
  ;({ app } = await createTestApp())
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
