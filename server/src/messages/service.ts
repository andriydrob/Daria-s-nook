import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { conversations, messages, posts, users, type User } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import { notifyMessage } from '../push/notify.js'
import type { PushConfig } from '../push/send.js'
import { findPost, selectPosts } from '../posts/service.js'
import type { ChatStatus, Conversation, MessageThread } from '../shared/types.js'
import { assertNotBlocked, hasBlocked, notBlocked, userLiteColumns, visibleTo } from '../users/service.js'

type ConversationRow = typeof conversations.$inferSelect

const between = (a: string, b: string) =>
  or(
    and(eq(conversations.requesterId, a), eq(conversations.recipientId, b)),
    and(eq(conversations.requesterId, b), eq(conversations.recipientId, a)),
  )

/** What this side sees. The sender of a declined request isn't told: for them it just stays unanswered. */
function statusFor(chat: ConversationRow | undefined, userId: string): ChatStatus {
  if (!chat) return 'none'
  if (chat.status === 'accepted') return 'accepted'
  if (chat.requesterId === userId) return 'outgoing'
  return chat.status === 'pending' ? 'incoming' : 'none'
}

const readAt = (chat: ConversationRow, userId: string) => (chat.requesterId === userId ? chat.requesterReadAt : chat.recipientReadAt)

/** Whether the other side has read this message of mine. Not shown until they accept: a request mustn't reveal it was opened. */
function readByOther(chat: ConversationRow, userId: string, message: { senderId: string; createdAt: Date }) {
  const theirs = chat.requesterId === userId ? chat.recipientReadAt : chat.requesterReadAt
  return message.senderId === userId && chat.status === 'accepted' && !!theirs && theirs >= message.createdAt
}

// shortcut: 100 latest chats, add cursor pagination when someone has more
export async function listConversations(db: Db, userId: string): Promise<Conversation[]> {
  const rows = await db
    .select({ chat: conversations, user: userLiteColumns })
    .from(conversations)
    .innerJoin(users, and(ne(users.id, userId), or(eq(users.id, conversations.requesterId), eq(users.id, conversations.recipientId))))
    .where(and(or(eq(conversations.requesterId, userId), and(eq(conversations.recipientId, userId), ne(conversations.status, 'declined'))), notBlocked(userId)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(100)
  if (!rows.length) return []

  const latest = await db
    .selectDistinctOn([messages.conversationId])
    .from(messages)
    .where(inArray(messages.conversationId, rows.map((r) => r.chat.id)))
    .orderBy(messages.conversationId, desc(messages.createdAt), desc(messages.id))
  const lastOf = new Map(latest.map((m) => [m.conversationId, m]))

  return rows.flatMap(({ chat, user }) => {
    const last = lastOf.get(chat.id)
    if (!last) return []
    const mine = last.senderId === userId
    const read = readAt(chat, userId)
    return {
      user,
      status: statusFor(chat, userId),
      lastMessage: { body: last.body, mine, read: readByOther(chat, userId, last), createdAt: last.createdAt.toISOString() },
      unread: !mine && (!read || last.createdAt > read),
    }
  })
}

/** Opening a chat also marks it read, up to the newest message returned. */
export async function getThread(db: Db, userId: string, other: User): Promise<MessageThread> {
  const [chat] = await db.select().from(conversations).where(between(userId, other.id))
  const status = statusFor(chat, userId)
  const { id, username, displayName, avatarUrl } = other
  const user = { id, username, displayName, avatarUrl }
  if (await hasBlocked(db, userId, other.id)) return { user, status: 'blocked', messages: [] }
  if (!chat || status === 'none') return { user, status, messages: [] }

  // shortcut: the latest 200 messages, add "load earlier" when chats get longer
  const rows = await db.select().from(messages).where(eq(messages.conversationId, chat.id)).orderBy(desc(messages.createdAt), desc(messages.id)).limit(200)
  const newest = rows[0]?.createdAt
  const read = readAt(chat, userId)
  if (newest && (!read || newest > read)) {
    await db.update(conversations).set(chat.requesterId === userId ? { requesterReadAt: newest } : { recipientReadAt: newest }).where(eq(conversations.id, chat.id))
  }
  // Checked for whoever is looking: forwarding doesn't open a closed profile's post to outsiders
  const postIds = rows.flatMap((m) => m.postId ?? [])
  const shared = postIds.length ? await selectPosts(db, userId, and(inArray(posts.id, postIds), visibleTo(userId)), [desc(posts.id)], postIds.length) : []
  const postById = new Map(shared.map(({ post }) => [post.id, post]))
  return {
    user,
    status,
    messages: rows.reverse().map((m) => ({ id: m.id, body: m.body, post: postById.get(m.postId ?? '') ?? null, mine: m.senderId === userId, read: readByOther(chat, userId, m), createdAt: m.createdAt.toISOString() })),
  }
}

/**
 * The first message to someone is the request itself. Until it's accepted the sender can't add more;
 * the recipient accepts with a button or simply by answering.
 */
export async function sendMessage(db: Db, push: PushConfig | null, senderId: string, recipient: User, { id, body, postId }: { id?: string; body: string; postId?: string }) {
  if (senderId === recipient.id) throw new ApiError(400, 'cannot_message_self', 'Собі написати не вийде')
  await assertNotBlocked(db, senderId, recipient.id)
  const post = postId ? await findPost(db, postId, senderId) : null
  const sent = await db.transaction(async (tx) => {
    const created = await tx.insert(conversations).values({ requesterId: senderId, recipientId: recipient.id }).onConflictDoNothing().returning({ id: conversations.id })
    // FOR UPDATE: two quick taps can't both pass the "only one message" check
    const [chat] = await tx.select().from(conversations).where(between(senderId, recipient.id)).for('update')
    if (!chat) throw new ApiError(404, 'user_not_found', 'Такого читача не знайшлося')
    if (id) {
      const [already] = await tx.select({ id: messages.id }).from(messages).where(and(eq(messages.id, id), eq(messages.conversationId, chat.id), eq(messages.senderId, senderId)))
      if (already) return null // a retry of a message that did arrive
    }
    if (!created.length && chat.status !== 'accepted' && chat.requesterId === senderId) {
      throw new ApiError(409, 'request_pending', 'Запит уже надіслано. Дочекайся відповіді')
    }
    await tx.insert(messages).values({ id, conversationId: chat.id, senderId, body, postId: post && (post.parentId ?? post.id) })
    await tx
      .update(conversations)
      .set({ lastMessageAt: sql`now()`, ...(created.length ? {} : { status: 'accepted' as const }) })
      .where(eq(conversations.id, chat.id))
    return { isRequest: created.length > 0 }
  })
  if (sent) await notifyMessage(db, push, recipient.id, senderId, sent.isRequest ? null : body)
}

export async function answerChatRequest(db: Db, userId: string, requester: User, accept: boolean) {
  const changed = await db
    .update(conversations)
    .set({ status: accept ? 'accepted' : 'declined' })
    .where(and(eq(conversations.requesterId, requester.id), eq(conversations.recipientId, userId), eq(conversations.status, 'pending')))
    .returning({ id: conversations.id })
  if (!changed.length) throw new ApiError(404, 'request_not_found', 'Запит уже оброблено')
}
