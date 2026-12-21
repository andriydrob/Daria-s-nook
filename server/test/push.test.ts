import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activities, users } from '../src/db/schema.js'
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

  it('reminds at the chosen hour, and sends friends a digest of the last hour', async () => {
    const daria = await signUp(ctx.app, 'daria')
    const max = await signUp(ctx.app, 'max')
    await ctx.app.request('/api/push/subscription', json(subscription(1), daria.auth))
    await ctx.app.request('/api/push/subscription', json(subscription(2), max.auth))

    // Daria's reminder is due now (UTC hour), Max's is not
    const hour = new Date().getUTCHours()
    await ctx.app.request('/api/me/settings', { ...json({ reminderHour: hour, timeZone: 'UTC' }, daria.auth), method: 'PATCH' })
    await ctx.app.request('/api/me/settings', { ...json({ reminderHour: (hour + 1) % 24, timeZone: 'UTC', language: 'en' }, max.auth), method: 'PATCH' })

    // Max follows Daria; Daria finished a book during the previous hour
    await ctx.app.request('/api/users/daria/follow', json({}, max.auth))
    const book = (await (await ctx.app.request('/api/books', json({ title: 'Intermezzo', authors: ['Михайло Коцюбинський'], description: null, firstPublishYear: 1908, coverUrl: null }, daria.auth))).json()) as BookDetails
    await ctx.app.request(`/api/shelf/${book.id}`, { ...json({ status: 'read' }, daria.auth), method: 'PUT' })
    const lastHour = new Date(Date.now() - 60 * 60 * 1000)
    await ctx.db.update(activities).set({ createdAt: lastHour }).where(eq(activities.userId, daria.userId))

    const res = await cron()
    expect(await res.json()).toEqual({ reminders: 1, digests: 1, recommendations: 0 })
    expect(sent.find((s) => s.endpoint.endsWith('/1'))?.payload.title).toBe('Час почитати 📖')
    // Max reads in English
    expect(sent.find((s) => s.endpoint.endsWith('/2'))?.payload).toMatchObject({ body: 'daria finished “Intermezzo”', url: `/books/${book.id}` })

    // Friends' notifications can be switched off
    sent.length = 0
    await ctx.db.update(users).set({ notifyFriends: false }).where(eq(users.id, max.userId))
    expect(await (await cron()).json()).toMatchObject({ digests: 0 })
  })
})
