import type { BookInput, MessageInput, PostInput, ReportInput, ShelfEntryInput, UpdateProfileInput } from '@shared/schemas'
import type {
  ActiveSession,
  AuthResponse,
  UserSettings,
  BookNote,
  BookDetails,
  BookReading,
  MonthStats,
  ReadingNow,
  BookSummary,
  Conversation,
  FeedItem,
  Me,
  MessageThread,
  Page,
  Post,
  PostThread,
  Profile,
  Review,
  ShelfEntry,
  ShelfItem,
  ShelfStatus,
  UploadTarget,
  UserLite,
} from '@shared/types'
import { api } from './client'

const qs = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString()
  return search ? `?${search}` : ''
}

export type ShelfSort = 'recent' | 'title' | 'author' | 'rating'

/** All API calls in one place: pages use these, never raw URLs. */
export const endpoints = {
  searchBooks: (q: string, signal?: AbortSignal) => api<BookSummary[]>(`/books/search${qs({ q })}`, { signal }),
  book: (id: string) => api<BookDetails>(`/books/${encodeURIComponent(id)}`),
  bookByIsbn: (isbn: string) => api<BookDetails>(`/books/isbn/${encodeURIComponent(isbn)}`),
  description: (id: string) => api<{ description: string | null }>(`/books/${id}/description`),
  createBook: (input: BookInput) => api<BookDetails>('/books', { method: 'POST', body: input }),
  updateBook: (id: string, input: BookInput) => api<BookDetails>(`/books/${id}`, { method: 'PUT', body: input }),

  myShelf: (params: { status?: ShelfStatus; sort?: ShelfSort; q?: string }) => api<ShelfItem[]>(`/shelf${qs(params)}`),
  saveShelfEntry: (bookId: string, input: ShelfEntryInput) => api<ShelfEntry>(`/shelf/${encodeURIComponent(bookId)}`, { method: 'PUT', body: input }),
  removeFromShelf: (bookId: string) => api<void>(`/shelf/${bookId}`, { method: 'DELETE' }),

  reviews: (bookId: string) => api<Review[]>(`/books/${bookId}/reviews`),
  saveReview: (bookId: string, body: string, spoiler: boolean) => api<Review>(`/books/${bookId}/review`, { method: 'PUT', body: { body, spoiler } }),
  deleteReview: (bookId: string) => api<void>(`/books/${bookId}/review`, { method: 'DELETE' }),
  setLike: (reviewId: string, liked: boolean) => api<void>(`/reviews/${reviewId}/like`, { method: liked ? 'POST' : 'DELETE' }),

  updateMe: (input: UpdateProfileInput) => api<Me>('/me', { method: 'PATCH', body: input }),
  deleteMe: (password: string) => api<void>('/me', { method: 'DELETE', body: { password } }),
  updateSettings: (settings: Partial<UserSettings>) => api<Me>('/me/settings', { method: 'PATCH', body: settings }),
  changeEmail: (email: string, password: string) => api<Me>('/me/email', { method: 'PATCH', body: { email, password } }),
  // Answers with a fresh session: the server signs out every other device
  changePassword: (currentPassword: string, newPassword: string) =>
    api<AuthResponse>('/auth/password', { method: 'POST', body: { currentPassword, newPassword } }),
  followRequests: () => api<UserLite[]>('/me/requests'),
  answerRequest: (username: string, approve: boolean) =>
    api<void>(`/me/requests/${encodeURIComponent(username)}`, { method: approve ? 'POST' : 'DELETE' }),

  blockedUsers: () => api<UserLite[]>('/me/blocks'),
  setBlocked: (username: string, blocked: boolean) => api<void>(`/users/${encodeURIComponent(username)}/block`, { method: blocked ? 'POST' : 'DELETE' }),
  report: (report: ReportInput) => api<void>('/reports', { method: 'POST', body: report }),

  pushKey: () => api<{ publicKey: string }>('/push/key'),
  subscribePush: (subscription: PushSubscriptionJSON & { replaces?: string }) => api<void>('/push/subscription', { method: 'POST', body: subscription }),
  unsubscribePush: (endpoint: string) => api<void>('/push/subscription', { method: 'DELETE', body: { endpoint } }),

  searchUsers: (q: string, signal?: AbortSignal) => api<UserLite[]>(`/users${qs({ q })}`, { signal }),
  profile: (username: string) => api<Profile>(`/users/${encodeURIComponent(username)}`),
  userShelf: (username: string) => api<ShelfItem[]>(`/users/${encodeURIComponent(username)}/shelf`),
  follows: (username: string, direction: 'followers' | 'following') =>
    api<UserLite[]>(`/users/${encodeURIComponent(username)}/${direction}`),
  setFollow: (username: string, following: boolean) =>
    api<void>(`/users/${encodeURIComponent(username)}/follow`, { method: following ? 'POST' : 'DELETE' }),

  activeSession: () => api<ActiveSession | null>('/reading/active'),
  // `at` = the moment of the tap, so the timer doesn't jump by the network delay
  startSession: (bookId: string, at: string) => api<ActiveSession>('/reading/sessions', { method: 'POST', body: { bookId, at } }),
  finishSession: (id: string, endPage: number) => api<BookReading>(`/reading/sessions/${id}/finish`, { method: 'POST', body: { endPage } }),
  pauseSession: (id: string, at: string) => api<ActiveSession>(`/reading/sessions/${id}/pause`, { method: 'POST', body: { at } }),
  resumeSession: (id: string, at: string) => api<ActiveSession>(`/reading/sessions/${id}/resume`, { method: 'POST', body: { at } }),
  notes: (bookId: string) => api<BookNote[]>(`/reading/books/${encodeURIComponent(bookId)}/notes`),
  addNote: (bookId: string, note: { body?: string; imageUrl?: string }) =>
    api<BookNote>(`/reading/books/${encodeURIComponent(bookId)}/notes`, { method: 'POST', body: note }),
  deleteNote: (id: string) => api<void>(`/reading/notes/${id}`, { method: 'DELETE' }),
  cancelSession: (id: string) => api<void>(`/reading/sessions/${id}`, { method: 'DELETE' }),
  bookReading: (bookId: string) => api<BookReading>(`/reading/books/${encodeURIComponent(bookId)}`),
  monthStats: (month: string) => api<MonthStats>(`/reading/month${qs({ month, tz: Intl.DateTimeFormat().resolvedOptions().timeZone })}`),
  readingNow: () => api<ReadingNow[]>('/reading/now'),

  feed: (cursor?: string) => api<Page<FeedItem | Post>>(`/feed${qs({ tab: 'friends', cursor })}`),
  forYou: (cursor?: string) => api<Page<Post>>(`/feed/for-you${qs({ cursor })}`),
  post: (id: string) => api<PostThread>(`/posts/${encodeURIComponent(id)}`),
  savedPosts: (cursor?: string) => api<Page<Post>>(`/feed/saved${qs({ cursor })}`),
  createPost: (post: PostInput) => api<Post>('/posts', { method: 'POST', body: post }),
  replyToPost: (id: string, body: string) => api<Post>(`/posts/${id}/replies`, { method: 'POST', body: { body } }),
  deletePost: (id: string) => api<void>(`/posts/${id}`, { method: 'DELETE' }),
  setPostLike: (id: string, liked: boolean) => api<void>(`/posts/${id}/like`, { method: liked ? 'POST' : 'DELETE' }),

  setPostSaved: (id: string, saved: boolean) => api<void>(`/posts/${id}/save`, { method: saved ? 'POST' : 'DELETE' }),

  conversations: () => api<Conversation[]>('/messages'),
  messages: (username: string) => api<MessageThread>(`/messages/${encodeURIComponent(username)}`),
  sendMessage: (username: string, message: MessageInput) => api<MessageThread>(`/messages/${encodeURIComponent(username)}`, { method: 'POST', body: message }),
  answerChatRequest: (username: string, accept: boolean) =>
    api<void>(`/messages/${encodeURIComponent(username)}/request`, { method: accept ? 'POST' : 'DELETE' }),

  signUpload: (bucket: 'avatars' | 'covers' | 'notes', contentType: string) =>
    api<UploadTarget>('/uploads/sign', { method: 'POST', body: { bucket, contentType } }),
}

/** Query keys in one place, so invalidation after a mutation can't miss a typo. */
export const keys = {
  book: (id: string) => ['book', id] as const,
  reviews: (bookId: string) => ['reviews', bookId] as const,
  myShelf: ['shelf'] as const,
  profile: (username: string) => ['profile', username] as const,
  userShelf: (username: string) => ['userShelf', username] as const,
  follows: (username: string, direction: string) => ['follows', username, direction] as const,
  // Everything under 'posts' shows post cards; a like updates them all (see lib/posts.ts)
  posts: ['posts'] as const,
  feed: ['posts', 'friends'] as const,
  forYou: ['posts', 'forYou'] as const,
  savedPosts: ['posts', 'saved'] as const,
  post: (id: string) => ['posts', 'thread', id] as const,
  conversations: ['messages'] as const,
  messages: (username: string) => ['messages', username] as const,
  // Not under 'messages': these exist only on this device until they're delivered
  outbox: (username: string) => ['outbox', username] as const,
  // Everything under 'reading' is refreshed together after a timer starts or stops
  reading: ['reading'] as const,
  activeSession: ['reading', 'active'] as const,
  bookReading: (bookId: string) => ['reading', 'book', bookId] as const,
  month: (month: string) => ['reading', 'month', month] as const,
  readingNow: ['reading', 'now'] as const,
  notes: (bookId: string) => ['reading', 'notes', bookId] as const,
  followRequests: ['followRequests'] as const,
  blockedUsers: ['blockedUsers'] as const,
}
