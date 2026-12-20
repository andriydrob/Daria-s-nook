import type { BookInput, ShelfEntryInput, UpdateProfileInput } from '@shared/schemas'
import type {
  BookDetails,
  BookSummary,
  FeedItem,
  Me,
  Page,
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
  description: (id: string) => api<{ description: string | null }>(`/books/${id}/description`),
  createBook: (input: BookInput) => api<BookDetails>('/books', { method: 'POST', body: input }),
  updateBook: (id: string, input: BookInput) => api<BookDetails>(`/books/${id}`, { method: 'PUT', body: input }),

  myShelf: (params: { status?: ShelfStatus; sort?: ShelfSort; q?: string }) => api<ShelfItem[]>(`/shelf${qs(params)}`),
  saveShelfEntry: (bookId: string, input: ShelfEntryInput) => api<ShelfEntry>(`/shelf/${encodeURIComponent(bookId)}`, { method: 'PUT', body: input }),
  removeFromShelf: (bookId: string) => api<void>(`/shelf/${bookId}`, { method: 'DELETE' }),

  reviews: (bookId: string) => api<Review[]>(`/books/${bookId}/reviews`),
  saveReview: (bookId: string, body: string) => api<Review>(`/books/${bookId}/review`, { method: 'PUT', body: { body } }),
  deleteReview: (bookId: string) => api<void>(`/books/${bookId}/review`, { method: 'DELETE' }),
  setLike: (reviewId: string, liked: boolean) => api<void>(`/reviews/${reviewId}/like`, { method: liked ? 'POST' : 'DELETE' }),

  updateMe: (input: UpdateProfileInput) => api<Me>('/me', { method: 'PATCH', body: input }),
  deleteMe: (password: string) => api<void>('/me', { method: 'DELETE', body: { password } }),

  searchUsers: (q: string, signal?: AbortSignal) => api<UserLite[]>(`/users${qs({ q })}`, { signal }),
  profile: (username: string) => api<Profile>(`/users/${encodeURIComponent(username)}`),
  userShelf: (username: string) => api<ShelfItem[]>(`/users/${encodeURIComponent(username)}/shelf`),
  follows: (username: string, direction: 'followers' | 'following') =>
    api<UserLite[]>(`/users/${encodeURIComponent(username)}/${direction}`),
  setFollow: (username: string, following: boolean) =>
    api<void>(`/users/${encodeURIComponent(username)}/follow`, { method: following ? 'POST' : 'DELETE' }),

  feed: (cursor?: string) => api<Page<FeedItem>>(`/feed${qs({ cursor })}`),
  signUpload: (bucket: 'avatars' | 'covers', contentType: string) =>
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
  feed: ['feed'] as const,
}
