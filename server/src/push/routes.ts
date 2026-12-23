import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { pushSubscriptions } from '../db/schema.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { pushSubscriptionSchema } from '../shared/schemas.js'
import { runHourly } from './cron.js'

/** Device subscriptions for Web Push, and the hourly job that sends reminders and digests. */
export function pushRoutes({ db, push, cronSecret }: AppConfig) {
  const requirePush = () => {
    if (!push) throw new ApiError(503, 'push_disabled', 'Сповіщення поки не налаштовані на сервері')
    return push
  }
  return new Hono<AppEnv>()
    .get('/key', (c) => c.json({ publicKey: requirePush().publicKey }))
    .post('/subscription', async (c) => {
      requirePush()
      const userId = authUserId(c)
      const { endpoint, keys, replaces } = await parseBody(c, pushSubscriptionSchema)
      // The same device re-subscribing (or a new account on it) takes the endpoint over
      await db
        .insert(pushSubscriptions)
        .values({ userId, endpoint, p256dh: keys.p256dh, auth: keys.auth })
        .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: keys.p256dh, auth: keys.auth } })
      // Only the caller's own old endpoint: nobody can switch off someone else's device
      if (replaces && replaces !== endpoint) {
        await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, replaces), eq(pushSubscriptions.userId, userId)))
      }
      return c.body(null, 204)
    })
    .delete('/subscription', async (c) => {
      const { endpoint } = await parseBody(c, pushSubscriptionSchema.pick({ endpoint: true }))
      await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, authUserId(c))))
      return c.body(null, 204)
    })
    // Called every hour by the scheduler (GitHub Actions). Its own header, because Authorization carries user tokens.
    .get('/cron', async (c) => {
      const header = c.req.header('X-Cron-Secret') ?? ''
      if (!cronSecret || !timingSafeEqual(header, cronSecret)) throw new ApiError(401, 'unauthorized', 'Потрібен ключ планувальника')
      return c.json(await runHourly(db, requirePush()))
    })
}

/** Constant-time comparison, so the response time doesn't leak how much of the secret matched. */
function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
