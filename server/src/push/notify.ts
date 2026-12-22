import { and, eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { books, follows, users } from '../db/schema.js'
import { sendPush, type PushConfig } from './send.js'
import { lang, texts } from './texts.js'

// Notifications that go out the moment something happens. They never throw: a push that fails must not
// fail the shelf update or the follow that caused it.
// shortcut: sent before the response returns (adds ~0.2 s to these requests); move to a queue if followers grow to hundreds

/** Followers hear that someone they follow started or finished a book. */
export async function notifyFollowers(db: Db, push: PushConfig | null, actorId: string, bookId: string, type: 'started' | 'finished') {
  if (!push) return
  try {
    const [about] = await db
      .select({ name: users.displayName, title: books.title })
      .from(users)
      .innerJoin(books, eq(books.id, bookId))
      .where(eq(users.id, actorId))
    if (!about) return
    const followers = await db
      .select({ id: users.id, language: users.language })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(and(eq(follows.followeeId, actorId), eq(follows.accepted, true), eq(users.notifyFriends, true)))
    await Promise.all(
      followers.map((f) =>
        sendPush(db, push, f.id, { title: about.name, body: texts[lang(f.language)][type](about.name, about.title), url: `/books/${bookId}`, tag: `book-${bookId}` }),
      ),
    )
  } catch (err) {
    console.warn('notify followers failed', err)
  }
}

/** One person hears about a follow: a new follower, a request to approve, or an accepted request. */
export async function notifyFollow(db: Db, push: PushConfig | null, recipientId: string, actorId: string, kind: 'follow' | 'request' | 'accepted') {
  if (!push) return
  try {
    const [recipient] = await db.select({ language: users.language, notify: users.notifyFriends }).from(users).where(eq(users.id, recipientId))
    const [actor] = await db.select({ name: users.displayName, username: users.username }).from(users).where(eq(users.id, actorId))
    if (!recipient?.notify || !actor) return
    const url = kind === 'request' ? '/settings/requests' : `/u/${actor.username}`
    await sendPush(db, push, recipientId, { title: actor.name, body: texts[lang(recipient.language)][kind](actor.name), url, tag: `follow-${actorId}` })
  } catch (err) {
    console.warn('notify follow failed', err)
  }
}
