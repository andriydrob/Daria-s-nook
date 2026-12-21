// API response shapes, imported by the client so both sides stay in sync.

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
export type Me = PublicUser & { email: string }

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
  updatedAt: string
}

export type ShelfItem = ShelfEntry & { book: BookSummary }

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
}

export type Review = {
  id: string
  body: string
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

export type UploadTarget = { uploadUrl: string; publicUrl: string }
