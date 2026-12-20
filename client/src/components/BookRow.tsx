import type { BookSummary } from '@shared/types'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { authorsLine } from '../lib/format'
import { BookCover } from './BookCover'

/** One book in a list (search results, followers' activity): cover, title, authors, optional extra line. */
export function BookRow({ book, children }: { book: BookSummary; children?: ReactNode }) {
  return (
    <Link to={`/books/${book.id}`} viewTransition className="flex min-h-24 gap-4 rounded-card px-5 py-3 active:bg-surface-2">
      <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-14" />
      <div className="min-w-0 flex-1 self-center">
        <p className="line-clamp-2 font-serif text-lg leading-snug font-semibold">{book.title}</p>
        <p className="mt-0.5 truncate text-ink-muted">
          {authorsLine(book.authors)}
          {book.firstPublishYear ? ` · ${book.firstPublishYear}` : ''}
        </p>
        {children}
      </div>
    </Link>
  )
}

export function BookRowSkeleton() {
  return (
    <div aria-hidden="true" className="flex gap-4 px-5 py-3">
      <div className="aspect-[2/3] w-14 animate-pulse rounded-md bg-surface-2" />
      <div className="flex flex-1 flex-col justify-center gap-2">
        <div className="h-5 w-3/4 animate-pulse rounded-full bg-surface-2" />
        <div className="h-4 w-1/2 animate-pulse rounded-full bg-surface-2" />
      </div>
    </div>
  )
}
