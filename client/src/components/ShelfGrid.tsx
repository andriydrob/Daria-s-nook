import type { ShelfItem, ShelfStatus } from '@shared/types'
import { useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router'
import { t } from '../i18n/uk'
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

type GridProps = { items: ShelfItem[]; label?: string; onStatusChange?: (bookId: string, status: ShelfStatus) => void }

export function ShelfGrid({ items, label, onStatusChange }: GridProps) {
  // Empty cells complete the last row, so the plank always runs the full width like a real shelf
  const columns = useColumns()
  const fillers = (columns - (items.length % columns)) % columns
  return (
    <ShelfCells label={label}>
      {items.map(({ book, rating, status }) => (
        <Cell key={book.id}>
          <Link to={`/books/${book.id}`} viewTransition className="flex w-full flex-col items-center gap-1 transition-transform active:-translate-y-1">
            <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-full max-w-28" />
            {status === 'read' && rating ? <Stars value={rating} size={12} /> : !onStatusChange && <span className="h-3" />}
          </Link>
          {onStatusChange && (
            // The phone's own picker (a native select) sits invisibly over a small pill. The select keeps a 16px font:
            // iOS zooms the page into any smaller form field on focus.
            // The arrow is positioned on its own, so the status word stays exactly in the middle of the pill
            <div className="relative mt-1 mb-2 flex min-h-9 w-full max-w-28 items-center justify-center rounded-full border border-line bg-surface px-5 text-xs font-semibold focus-within:ring-2 focus-within:ring-accent">
              <span className="truncate">{t.shelf.status[status]}</span>
              <span aria-hidden="true" className="absolute right-2.5 text-ink-muted">▾</span>
              <select
                value={status}
                onChange={(e) => onStatusChange(book.id, e.target.value as ShelfStatus)}
                aria-label={t.shelf.quickStatus(book.title)}
                className="absolute inset-0 cursor-pointer text-base opacity-0"
              >
                {(Object.entries(t.shelf.status) as [ShelfStatus, string][]).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </div>
          )}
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
