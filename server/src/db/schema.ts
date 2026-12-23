import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import type { Appearance } from '../shared/types.js'

const id = () => uuid('id').primaryKey().defaultRandom()
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
// Every table has RLS enabled and no policies: Supabase's public REST API (anon key) can read nothing.
// Our server connects as the table owner, which bypasses RLS.
const userRef = (name = 'user_id') => uuid(name).notNull().references(() => users.id, { onDelete: 'cascade' })

export const users = pgTable(
  'users',
  {
    id: id(),
    email: text('email').notNull(), // stored lowercased
    username: text('username').notNull(), // stored lowercased, used in /u/:username
    displayName: text('display_name').notNull(),
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    passwordHash: text('password_hash').notNull(), // never leaves the server, see toPublicUser
    // Settings (see Settings screen)
    yearlyGoal: smallint('yearly_goal'), // books per year; null = no goal
    hideSpoilers: boolean('hide_spoilers').notNull().default(true),
    isPrivate: boolean('is_private').notNull().default(false), // followers need approval, shelves hidden from others
    language: text('language').notNull().default('uk'),
    timeZone: text('time_zone').notNull().default('Europe/Kyiv'), // for "remind me at 21:00"
    reminderHour: smallint('reminder_hour'), // local hour 0–23; null = no reminder
    notifyFriends: boolean('notify_friends').notNull().default(true),
    notifyRecommendations: boolean('notify_recommendations').notNull().default(true),
    appearance: jsonb('appearance').$type<Appearance>(), // null = never chosen
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_email_unique').on(t.email), uniqueIndex('users_username_unique').on(t.username)],
).enableRLS()

// Refresh tokens are stored as SHA-256 hashes: a leaked DB dump can't be used to log in.
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: userRef(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    replacedById: uuid('replaced_by_id'), // the token issued when this one was rotated
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('refresh_tokens_hash_unique').on(t.tokenHash), index('refresh_tokens_user_idx').on(t.userId)],
).enableRLS()

// Failed login attempts. Serverless functions share no memory, so rate limiting state lives in Postgres.
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: id(),
    key: text('key').notNull(), // "<ip>|<email>"
    createdAt: createdAt(),
  },
  (t) => [index('login_attempts_key_time_idx').on(t.key, t.createdAt)],
).enableRLS()

// Postgres full-text vector. Drizzle has no built-in tsvector type, so we declare it.
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' })

export const bookSource = pgEnum('book_source', ['gutenberg', 'openlibrary', 'google', 'user'])

// Metadata only (no book texts). Sources: Project Gutenberg catalog import, Open Library (saved on first view),
// and books added by users themselves.
export const books = pgTable(
  'books',
  {
    id: id(),
    source: bookSource('source').notNull(),
    externalId: text('external_id'), // Gutenberg ebook number, Open Library work key ("OL45883W") or Google volume id; null for user books
    title: text('title').notNull(),
    authors: text('authors').array().notNull().default(sql`'{}'::text[]`),
    coverUrl: text('cover_url'),
    description: text('description'), // '' = looked up, nothing found (so we don't ask the API again)
    subjects: text('subjects').array().notNull().default(sql`'{}'::text[]`),
    language: text('language'),
    firstPublishYear: smallint('first_publish_year'),
    pageCount: smallint('page_count'),
    isbn13: text('isbn13'),
    publisher: text('publisher'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    // Kept up to date by Postgres itself. nook_join is an IMMUTABLE wrapper (see migration 0000),
    // because generated columns only accept immutable functions and array_to_string is not one.
    search: tsvector('search').generatedAlwaysAs(sql`to_tsvector('simple', "title" || ' ' || nook_join("authors"))`),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('books_source_external_unique').on(t.source, t.externalId),
    index('books_search_idx').using('gin', t.search),
    index('books_isbn13_idx').on(t.isbn13), // the same edition from another source is matched by ISBN
  ],
).enableRLS()

export const shelfStatus = pgEnum('shelf_status', ['want_to_read', 'reading', 'read'])

export const userBooks = pgTable(
  'user_books',
  {
    id: id(),
    userId: userRef(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    status: shelfStatus('status').notNull(),
    rating: smallint('rating'),
    startedAt: date('started_at'),
    finishedAt: date('finished_at'),
    note: text('note'),
    // Reading progress. total_pages is this reader's edition; null = use books.page_count
    currentPage: smallint('current_page'),
    totalPages: smallint('total_pages'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('user_books_user_book_unique').on(t.userId, t.bookId), // a book is on a user's shelf only once
    index('user_books_user_status_idx').on(t.userId, t.status),
    index('user_books_book_idx').on(t.bookId), // average rating per book
    check('user_books_rating_range', sql`${t.rating} between 1 and 5`),
    check('user_books_pages', sql`${t.currentPage} >= 0 and ${t.totalPages} > 0`),
    check('user_books_dates_order', sql`${t.finishedAt} is null or ${t.startedAt} is null or ${t.finishedAt} >= ${t.startedAt}`),
  ],
).enableRLS()

// The star rating lives in user_books (one source of truth); a review is the text part.
export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    userId: userRef(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    spoiler: boolean('spoiler').notNull().default(false), // hidden behind "show spoiler" for other readers
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('reviews_user_book_unique').on(t.userId, t.bookId),
    index('reviews_book_time_idx').on(t.bookId, t.createdAt),
  ],
).enableRLS()

/** Private notes about a book: a thought, a quote, or a photo of a page. */
export const bookNotes = pgTable(
  'book_notes',
  {
    id: id(),
    userId: userRef(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    body: text('body'),
    imageUrl: text('image_url'),
    createdAt: createdAt(),
  },
  (t) => [
    index('book_notes_user_book_idx').on(t.userId, t.bookId, t.createdAt),
    check('book_notes_not_empty', sql`${t.body} is not null or ${t.imageUrl} is not null`),
  ],
).enableRLS()

export const reviewLikes = pgTable(
  'review_likes',
  {
    reviewId: uuid('review_id').notNull().references(() => reviews.id, { onDelete: 'cascade' }),
    userId: userRef(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.userId] })], // composite PK = one like per user
).enableRLS()

export const follows = pgTable(
  'follows',
  {
    followerId: userRef('follower_id'),
    followeeId: userRef('followee_id'),
    // false = a request to a private profile, waiting for the owner's approval
    accepted: boolean('accepted').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    index('follows_followee_idx').on(t.followeeId), // "who follows me"
    check('follows_not_self', sql`${t.followerId} <> ${t.followeeId}`),
  ],
).enableRLS()

export const activityType = pgEnum('activity_type', ['want_to_read', 'started_reading', 'finished_reading', 'rated', 'reviewed'])

export const activities = pgTable(
  'activities',
  {
    id: id(),
    userId: userRef(),
    type: activityType('type').notNull(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    rating: smallint('rating'),
    reviewId: uuid('review_id').references(() => reviews.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  // Feed query: activities of followed users, newest first, cursor-paginated by (created_at, id)
  (t) => [index('activities_user_time_idx').on(t.userId, t.createdAt.desc(), t.id)],
).enableRLS()

/** One sitting with a book: started with a timer, finished with the page the reader stopped at. */
export const readingSessions = pgTable(
  'reading_sessions',
  {
    id: id(),
    userId: userRef(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }), // null = the timer is running
    // Pauses don't count as reading: time read = ended_at - started_at - paused_seconds
    pausedAt: timestamp('paused_at', { withTimezone: true }), // set while on pause
    pausedSeconds: integer('paused_seconds').notNull().default(0),
    startPage: smallint('start_page').notNull(),
    endPage: smallint('end_page'),
  },
  (t) => [
    // The database itself guarantees one running timer per reader
    uniqueIndex('reading_sessions_one_active').on(t.userId).where(sql`${t.endedAt} is null`),
    index('reading_sessions_user_time_idx').on(t.userId, t.startedAt),
    check('reading_sessions_pages', sql`${t.startPage} >= 0 and (${t.endPage} is null or ${t.endPage} >= ${t.startPage})`),
  ],
).enableRLS()

/** What readers write in the feed. A post with parent_id is a reply in that post's discussion. */
export const posts = pgTable(
  'posts',
  {
    id: id(),
    userId: userRef(),
    parentId: uuid('parent_id').references((): AnyPgColumn => posts.id, { onDelete: 'cascade' }),
    bookId: uuid('book_id').references(() => books.id, { onDelete: 'set null' }),
    body: text('body').notNull(), // '' = just a photo
    imageUrl: text('image_url'),
    createdAt: createdAt(),
  },
  (t) => [
    index('posts_user_time_idx').on(t.userId, t.createdAt.desc(), t.id), // friends feed
    index('posts_parent_time_idx').on(t.parentId, t.createdAt), // replies
  ],
).enableRLS()

export const postLikes = pgTable(
  'post_likes',
  {
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: userRef(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
).enableRLS()

/** Bookmarks. Only their owner sees them. */
export const postSaves = pgTable(
  'post_saves',
  {
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: userRef(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] }), index('post_saves_user_time_idx').on(t.userId, t.createdAt)],
).enableRLS()

export const chatStatus = pgEnum('chat_status', ['pending', 'accepted', 'declined'])

/** A private chat of two readers. It starts as a request: the requester's first message. */
export const conversations = pgTable(
  'conversations',
  {
    id: id(),
    requesterId: userRef('requester_id'),
    recipientId: userRef('recipient_id'),
    status: chatStatus('status').notNull().default('pending'),
    requesterReadAt: timestamp('requester_read_at', { withTimezone: true }),
    recipientReadAt: timestamp('recipient_read_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    // One chat per pair, whoever wrote first
    uniqueIndex('conversations_pair_unique').on(sql`least(${t.requesterId}, ${t.recipientId})`, sql`greatest(${t.requesterId}, ${t.recipientId})`),
    index('conversations_requester_idx').on(t.requesterId),
    index('conversations_recipient_idx').on(t.recipientId),
    check('conversations_not_self', sql`${t.requesterId} <> ${t.recipientId}`),
  ],
).enableRLS()

export const messages = pgTable(
  'messages',
  {
    id: id(),
    conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: userRef('sender_id'),
    body: text('body').notNull(), // '' = a forwarded post without text
    postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('messages_conversation_time_idx').on(t.conversationId, t.createdAt.desc())],
).enableRLS()

/** Blocked = the two don't see each other anywhere, whoever blocked whom (see notBlocked in users/service.ts). */
export const blocks = pgTable(
  'blocks',
  {
    blockerId: userRef('blocker_id'),
    blockedId: userRef('blocked_id'),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index('blocks_blocked_idx').on(t.blockedId),
    check('blocks_not_self', sql`${t.blockerId} <> ${t.blockedId}`),
  ],
).enableRLS()

export const reportReason = pgEnum('report_reason', ['spam', 'abuse', 'explicit', 'other'])

/** Complaints. shortcut: reviewed by hand in the Supabase table editor, build an admin screen when they become frequent */
export const reports = pgTable(
  'reports',
  {
    id: id(),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    reportedUserId: userRef('reported_user_id'),
    postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }), // null = about the person
    // A copy: the author may delete the post before anyone looks
    postBody: text('post_body'),
    postImageUrl: text('post_image_url'),
    reason: reportReason('reason').notNull(),
    details: text('details'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }), // set by hand once handled
    createdAt: createdAt(),
  },
  (t) => [index('reports_reporter_idx').on(t.reporterId, t.reportedUserId)],
).enableRLS()

export type User = typeof users.$inferSelect

/** Web Push subscriptions: one per device/browser where the reader allowed notifications. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: id(),
    userId: userRef(),
    endpoint: text('endpoint').notNull(), // the push service URL (unique per device)
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('push_subscriptions_endpoint_unique').on(t.endpoint), index('push_subscriptions_user_idx').on(t.userId)],
).enableRLS()
