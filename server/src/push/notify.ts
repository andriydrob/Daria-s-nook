import { and, eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { books, follows, users } from '../db/schema.js'
import { sendPush, type PushConfig, type PushMessage } from './send.js'
import { lang, texts, type Lang } from './texts.js'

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

type Texts = (typeof texts)[Lang]

/** One person hears about something another person did to them. */
async function notifyPerson(db: Db, push: PushConfig | null, recipientId: string, actorId: string, message: (t: Texts, actor: { name: string; username: string }) => Omit<PushMessage, 'title'>) {
  if (!push) return
  try {
    const [recipient] = await db.select({ language: users.language, notify: users.notifyFriends }).from(users).where(eq(users.id, recipientId))
    const [actor] = await db.select({ name: users.displayName, username: users.username }).from(users).where(eq(users.id, actorId))
    if (!recipient?.notify || !actor) return
    await sendPush(db, push, recipientId, { title: actor.name, ...message(texts[lang(recipient.language)], actor) })
  } catch (err) {
    console.warn('notify person failed', err)
  }
}

/** A new follower, a request to approve, or an accepted request. */
export const notifyFollow = (db: Db, push: PushConfig | null, recipientId: string, actorId: string, kind: 'follow' | 'request' | 'accepted') =>
  notifyPerson(db, push, recipientId, actorId, (t, actor) => ({
    body: t[kind](actor.name),
    url: kind === 'request' ? '/settings/requests' : `/u/${actor.username}`,
    tag: `follow-${actorId}`,
  }))

const preview = (text: string) => (text.length > 120 ? `${text.slice(0, 119)}…` : text)

export const notifyReply = (db: Db, push: PushConfig | null, recipientId: string, actorId: string, postId: string, body: string) =>
  notifyPerson(db, push, recipientId, actorId, (t) => ({ body: t.replied(preview(body)), url: `/posts/${postId}`, tag: `post-${postId}` }))

/** `body` null = a request to chat: a stranger's text stays out of the notification. */
export const notifyMessage = (db: Db, push: PushConfig | null, recipientId: string, actorId: string, body: string | null) =>
  notifyPerson(db, push, recipientId, actorId, (t, actor) => ({
    body: body === null ? t.chatRequest(actor.name) : body ? preview(body) : t.sharedPost(actor.name),
    url: `/messages/${actor.username}`,
    tag: `chat-${actorId}`,
  }))
