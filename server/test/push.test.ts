import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pushSubscriptions, users } from '../src/db/schema.js'
import type { BookDetails } from '../src/shared/types.js'
import { createTestApp, json, signUp } from './testApp.js'

// No real push service in tests: record what would be sent
const sent = vi.hoisted(() => [] as { endpoint: string; payload: { title: string; body: string; url: string } }[])
vi.mock('web-push', () => ({
  default: {
    sendNotification: async (sub: { endpoint: string }, payload: string) => {
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) })
      return { statusCode: 201 }
    },
  },
}))

const CRON_SECRET = 'cron-secret-that-is-at-least-32-characters'
const push = { publicKey: 'public', privateKey: 'private', subject: 'mailto:test@example.com' }
const subscription = (n: number) => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: 'key', auth: 'auth' } })

describe('push notifications', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeEach(async () => {
    sent.length = 0
    ctx = await createTestApp({ push, cronSecret: CRON_SECRET })
  })
  const cron = (secret = CRON_SECRET) => ctx.app.request('/api/push/cron', { headers: { 'X-Cron-Secret': secret } })

  it('protects the cron endpoint and stores device subscriptions', async () => {
    expect((await cron('wrong-secret-that-is-at-least-32-characters')).status).toBe(401)
    const { auth } = await signUp(ctx.app, 'daria')
    expect((await ctx.app.request('/api/push/key')).status).toBe(200)
    expect((await ctx.app.request('/api/push/subscription', json(subscription(1)))).status).toBe(401)
    expect((await ctx.app.request('/api/push/subscription', json({ ...subscription(1), endpoint: 'http://insecure' }, auth))).status).toBe(400)
    expect((await ctx.app.request('/api/push/subscription', json(subscription(1), auth))).status).toBe(204)
  })

  it('keeps one endpoint per app: a new one replaces the old, but never someone else\'s', async () => {
    const daria = await signUp(ctx.app, 'daria')
    const max = await signUp(ctx.app, 'max')
    await ctx.app.request('/api/push/subscription', json(subscription(1), daria.auth))
    await ctx.app.request('/api/push/subscription', json(subscription(9), max.auth))
    // iOS gave Daria's app a new endpoint; a forged "replaces" can't remove Max's
    await ctx.app.request('/api/push/subscription', json({ ...subscription(2), replaces: subscription(1).endpoint }, daria.auth))
    await ctx.app.request('/api/push/subscription', json({ ...subscription(3), replaces: subscription(9).endpoint }, daria.auth))
    const rows = await ctx.db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions)
    expect(rows.map((r) => r.endpoint).sort()).toEqual(['https://push.example/2', 'https://push.example/3', 'https://push.example/9'])
  })

  it('reminds at the chosen hour', async () => {
    const daria = await signUp(ctx.app, 'daria')
    const max = await signUp(ctx.app, 'max')
    await ctx.app.request('/api/push/subscription', json(subscription(1), daria.auth))
    await ctx.app.request('/api/push/subscription', json(subscription(2), max.auth))

    // Daria's reminder is due now (UTC hour), Max's is not
    const hour = new Date().getUTCHours()
    await ctx.app.request('/api/me/settings', { ...json({ reminderHour: hour, timeZone: 'UTC' }, daria.auth), method: 'PATCH' })
    await ctx.app.request('/api/me/settings', { ...json({ reminderHour: (hour + 1) % 24, timeZone: 'UTC' }, max.auth), method: 'PATCH' })

    expect(await (await cron()).json()).toEqual({ reminders: 1, recommendations: 0 })
    expect(sent.map((s) => s.endpoint)).toEqual(['https://push.example/1'])
    expect(sent[0]!.payload.title).toBe('Час почитати 📖')
  })

  it("tells friends at once about follows and finished books, in each reader's language", async () => {
    const daria = await signUp(ctx.app, 'daria')
    const max = await signUp(ctx.app, 'max')
    await ctx.app.request('/api/push/subscription', json(subscription(1), daria.auth))
    await ctx.app.request('/api/push/subscription', json(subscription(2), max.auth))
    await ctx.app.request('/api/me/settings', { ...json({ language: 'en' }, max.auth), method: 'PATCH' })
    const toDaria = () => sent.filter((s) => s.endpoint.endsWith('/1')).map((s) => s.payload)
    const toMax = () => sent.filter((s) => s.endpoint.endsWith('/2')).map((s) => s.payload)

    // A new follower, once: following again changes nothing
    await ctx.app.request('/api/users/daria/follow', json({}, max.auth))
    await ctx.app.request('/api/users/daria/follow', json({}, max.auth))
    expect(toDaria()).toMatchObject([{ body: 'max тепер читає твої новини', url: '/u/max' }])

    // Daria finishes a book: Max hears right away; "want to read" stays quiet
    const book = (await (await ctx.app.request('/api/books', json({ title: 'Intermezzo', authors: ['Михайло Коцюбинський'], description: null, firstPublishYear: 1908, coverUrl: null }, daria.auth))).json()) as BookDetails
    await ctx.app.request(`/api/shelf/${book.id}`, { ...json({ status: 'want_to_read' }, daria.auth), method: 'PUT' })
    expect(toMax()).toEqual([])
    await ctx.app.request(`/api/shelf/${book.id}`, { ...json({ status: 'read' }, daria.auth), method: 'PUT' })
    expect(toMax()).toMatchObject([{ body: 'daria finished “Intermezzo” 🎉', url: `/books/${book.id}` }])

    // Private profile: a request, then "accepted" back to the one who asked
    sent.length = 0
    await ctx.app.request('/api/me/settings', { ...json({ isPrivate: true }, max.auth), method: 'PATCH' })
    await ctx.app.request('/api/users/max/follow', json({}, daria.auth))
    expect(toMax()).toMatchObject([{ body: 'daria wants to follow you', url: '/settings/requests' }])
    await ctx.app.request('/api/me/requests/daria', json({}, max.auth))
    expect(toDaria()).toMatchObject([{ body: 'max прийняв(-ла) твій запит', url: '/u/max' }])

    // Friends' notifications can be switched off
    sent.length = 0
    await ctx.db.update(users).set({ notifyFriends: false }).where(eq(users.id, max.userId))
    await ctx.app.request(`/api/shelf/${book.id}`, { ...json({ status: 'reading' }, daria.auth), method: 'PUT' })
    expect(toMax()).toEqual([])
  })
})
