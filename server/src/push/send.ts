import { eq, inArray } from 'drizzle-orm'
import webpush from 'web-push'
import type { Db } from '../db/client.js'
import { pushSubscriptions } from '../db/schema.js'

/** VAPID keys identify our server to the browsers' push services. Generate once: npx web-push generate-vapid-keys */
export type PushConfig = { publicKey: string; privateKey: string; subject: string }

/** What the service worker shows. `url` opens when the notification is tapped. */
export type PushMessage = { title: string; body: string; url: string; tag?: string }

/**
 * Sends one message to every device of a user. Subscriptions the push service no longer knows
 * (404/410: app removed, permission revoked) are deleted so we stop trying.
 */
export async function sendPush(db: Db, push: PushConfig, userId: string, message: PushMessage) {
  const subscriptions = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId))
  const gone: string[] = []
  await Promise.all(
    subscriptions.map((s) =>
      webpush
        .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
          vapidDetails: push,
          TTL: 60 * 60 * 6, // a reminder that arrives 6 hours late is no longer useful
        })
        .catch((err: { statusCode?: number }) => {
          if (err.statusCode === 404 || err.statusCode === 410) gone.push(s.id)
          else console.warn('push failed', err.statusCode)
        }),
    ),
  )
  if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone))
  return subscriptions.length - gone.length
}
