import type { ShelfItem } from '@shared/types'
import { useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router'
import { authorsLine } from '../lib/format'
import { BookCover } from './BookCover'
import { Stars } from './StarRating'

/**
 * Books standing on wooden shelves. Each grid cell draws its own piece of plank and the grid has no column gap,
 * so the pieces join into one continuous shelf per row at any number of columns.
 */
function ShelfCells({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className="grid grid-cols-3 px-3 sm:grid-cols-4 lg:grid-cols-5">
      {children}
    </ul>
  )
}

// Must match the grid-cols-* breakpoints below (Tailwind sm = 640px, lg = 1024px)
const queries = ['(min-width: 1024px)', '(min-width: 640px)'].map((q) => window.matchMedia(q))
const subscribe = (onChange: () => void) => {
  queries.forEach((q) => q.addEventListener('change', onChange))
  return () => queries.forEach((q) => q.removeEventListener('change', onChange))
}
const useColumns = () => useSyncExternalStore(subscribe, () => (queries[0]!.matches ? 5 : queries[1]!.matches ? 4 : 3))

function Cell({ children }: { children?: ReactNode }) {
  return (
    <li className="flex flex-col" aria-hidden={children ? undefined : true}>
      <div className="flex flex-1 flex-col items-center justify-end gap-1 px-2 pt-5">{children}</div>
      <div aria-hidden="true">
        <div className="h-2.5 bg-gradient-to-b from-wood to-wood-dark/90" />
        <div className="h-2.5 bg-wood-dark shadow-[0_8px_14px_-6px_rgb(var(--c-shadow)/0.5)]" />
      </div>
    </li>
  )
}

export function ShelfGrid({ items, label }: { items: ShelfItem[]; label?: string }) {
  // Empty cells complete the last row, so the plank always runs the full width like a real shelf
  const columns = useColumns()
  const fillers = (columns - (items.length % columns)) % columns
  return (
    <ShelfCells label={label}>
      {items.map(({ book, rating, status }) => (
        <Cell key={book.id}>
          <Link to={`/books/${book.id}`} viewTransition className="flex w-full flex-col items-center gap-1 transition-transform active:-translate-y-1">
            <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-full max-w-28" />
            {status === 'read' && rating ? <Stars value={rating} size={12} /> : <span className="h-3" />}
          </Link>
        </Cell>
      ))}
      {Array.from({ length: fillers }, (_, i) => <Cell key={`empty-${i}`} />)}
    </ShelfCells>
  )
}

export function ShelfGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <ShelfCells>
      {Array.from({ length: count }, (_, i) => (
        <Cell key={i}>
          <div className="aspect-[2/3] w-full max-w-28 animate-pulse rounded-md bg-surface-2 motion-reduce:animate-none" />
          <span className="h-3" />
        </Cell>
      ))}
    </ShelfCells>
  )
}
