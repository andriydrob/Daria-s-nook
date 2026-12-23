// API response shapes, imported by the client so both sides stay in sync.
import type { z } from 'zod'
import type { appearanceSchema } from './schemas.js'

/** Profile data anyone may see. Never contains email or password hash. */
export type PublicUser = {
  id: string
  username: string
  displayName: string
  bio: string
  avatarUrl: string | null
  createdAt: string
}

/** Minimal user info for lists, feed items, reviews. */
export type UserLite = Pick<PublicUser, 'id' | 'username' | 'displayName' | 'avatarUrl'>

/** The signed-in user's own data. */
export type Language = 'uk' | 'en'

/** Theme, palette and text size (Appearance screen). */
export type Appearance = z.infer<typeof appearanceSchema>

/** The reader's own settings (Settings screen). */
export type UserSettings = {
  yearlyGoal: number | null
  hideSpoilers: boolean
  isPrivate: boolean
  language: Language
  timeZone: string
  reminderHour: number | null
  notifyFriends: boolean
  notifyRecommendations: boolean
  appearance: Appearance | null // null = never chosen
}

export type Me = PublicUser & { email: string; settings: UserSettings; pendingRequests: number }

export type AuthResponse = { accessToken: string; user: Me }

/** Every error response has this shape. `fields` maps input names to messages for form errors. */
export type ApiErrorBody = {
  error: { code: string; message: string; fields?: Record<string, string> }
}

/** Cursor pagination: pass nextCursor back as ?cursor= to get the next page; null = no more. */
export type Page<T> = { items: T[]; nextCursor: string | null }

export type BookSource = 'gutenberg' | 'openlibrary' | 'google' | 'user'

/**
 * `id` is our uuid, or "ol-<workKey>" / "gb-<volumeId>" for an Open Library / Google Books hit not saved yet.
 * The client doesn't care: it just opens /books/:id.
 */
export type BookSummary = {
  id: string
  source: BookSource
  title: string
  authors: string[]
  coverUrl: string | null
  firstPublishYear: number | null
}

export type ShelfStatus = 'want_to_read' | 'reading' | 'read'

export type ShelfEntry = {
  bookId: string
  status: ShelfStatus
  rating: number | null
  startedAt: string | null // YYYY-MM-DD
  finishedAt: string | null
  note: string | null
  currentPage: number | null
  totalPages: number | null // this reader's edition; null = use the book's pageCount
  updatedAt: string
}

/** `catalogRef` is the id search results use for this book ("ol-…", "gb-…"), so the app can match them to the shelf. */
export type ShelfItem = ShelfEntry & { book: BookSummary; catalogRef: string | null }

export type BookDetails = BookSummary & {
  description: string | null
  subjects: string[]
  language: string | null
  pageCount: number | null
  isbn13: string | null
  publisher: string | null
  sourceUrl: string | null // link to the book on Gutenberg / Open Library / Google Books
  averageRating: number | null
  ratingsCount: number
  readersCount: number
  createdByMe: boolean
  myShelf: ShelfEntry | null
}

export type ProfileStats = { read: number; readThisYear: number; reading: number; wantToRead: number }

export type Profile = {
  user: PublicUser
  stats: ProfileStats
  followersCount: number
  followingCount: number
  isMe: boolean
  isFollowing: boolean
  /** Asked to follow a private profile, waiting for approval */
  requested: boolean
  isPrivate: boolean
  /** The viewer blocked this reader */
  isBlocked: boolean
  /** False for a blocked reader or a private profile the viewer doesn't follow: shelves and activity stay hidden */
  canSeeShelves: boolean
}

export type Review = {
  id: string
  body: string
  spoiler: boolean
  rating: number | null // the author's star rating from their shelf
  createdAt: string
  updatedAt: string
  user: UserLite
  likesCount: number
  likedByMe: boolean
}

export type ActivityType = 'want_to_read' | 'started_reading' | 'finished_reading' | 'rated' | 'reviewed'

export type FeedItem = {
  id: string
  type: ActivityType
  createdAt: string
  rating: number | null
  user: UserLite
  book: BookSummary
  review: { id: string; body: string } | null
}

/** A post in the feed or a reply under it. */
export type Post = {
  type: 'post' // tells it apart from book news in the friends feed
  id: string
  body: string
  createdAt: string
  user: UserLite
  book: BookSummary | null
  imageUrl: string | null
  likesCount: number
  likedByMe: boolean
  savedByMe: boolean
  repliesCount: number
}
export type PostThread = { post: Post; replies: Post[] }

/** incoming/outgoing = a request waiting for an answer; none = nobody wrote yet; blocked = by the reader who is looking */
export type ChatStatus = 'none' | 'blocked' | 'incoming' | 'outgoing' | 'accepted'
export type Conversation = { user: UserLite; status: ChatStatus; lastMessage: { body: string; mine: boolean; read: boolean; createdAt: string }; unread: boolean }
/** An empty body without a post = a forwarded post that was deleted or that this reader may not see. */
/** `read` is about the reader's own messages: the other side has opened the chat since */
export type ChatMessage = { id: string; body: string; post: Post | null; mine: boolean; read: boolean; createdAt: string }
export type MessageThread = { user: UserLite; status: ChatStatus; messages: ChatMessage[] }

/** The running timer. Elapsed time is computed from startedAt, so it survives reloads and closed tabs. */
export type ActiveSession = {
  id: string
  startedAt: string
  pausedAt: string | null // on pause since then; null = the timer is running
  pausedSeconds: number // earlier pauses, already finished
  startPage: number
  book: BookSummary
  totalPages: number | null
}

export type ReadingSession = {
  id: string
  startedAt: string
  endedAt: string
  startPage: number
  endPage: number
  minutes: number
}

/** Everything the reading screen needs for one book: progress, speed and the diary. */
export type BookReading = {
  status: ShelfStatus | null
  currentPage: number
  totalPages: number | null
  pagesPerHour: number | null // null until there is a session of at least a minute with pages read
  sessions: ReadingSession[] // newest first
  active: ActiveSession | null // the reader's running timer, whichever book it is for
}

export type MonthDay = { date: string; minutes: number; pages: number; book: BookSummary } // book read longest that day
export type MonthBook = { book: BookSummary; minutes: number; pages: number; currentPage: number | null; totalPages: number | null }
export type MonthStats = { month: string; days: MonthDay[]; books: MonthBook[]; totals: { minutes: number; pages: number; sessions: number } }

/** A followed reader with a running timer, for "Reading now" on the home screen. */
export type BookNote = { id: string; body: string | null; imageUrl: string | null; createdAt: string }

export type ReadingNow = { sessionId: string; startedAt: string; pausedSeconds: number; user: UserLite; book: BookSummary; description: string | null }

export type UploadTarget = { uploadUrl: string; publicUrl: string }
