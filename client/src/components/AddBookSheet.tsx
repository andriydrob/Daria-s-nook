import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { endpoints } from '../api/endpoints'
import { t } from '../i18n/uk'
import { ApiError } from '../api/client'
import { errorMessage } from '../lib/forms'
import { readScans, rememberScan } from '../lib/scanHistory'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { BarcodeScanner } from './BarcodeScanner'
import { BookRow, BookRowSkeleton } from './BookRow'
import { Button } from './Button'
import { BarcodeIcon, ClockIcon, PlusIcon, SearchIcon } from './icons'
import { ShelfButton } from './ShelfButton'
import { Sheet } from './Sheet'

type Mode = 'search' | 'scan' | 'history'

// "978-966-..." or "0-7475-3269-9" typed into the search box: look the book up by ISBN instead
const asIsbn = (q: string) => {
  const digits = q.replace(/[\s-]/g, '')
  return /^(97[89]\d{10}|\d{9}[\dXx])$/.test(digits) ? digits : null
}

/** The "+" in the tab bar: find a book by name, scan its barcode, or add it by hand. */
export function AddBookSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('search')
  const [q, setQ] = useState('')
  const term = useDebouncedValue(q.trim(), 300)
  const isbn = asIsbn(term)

  const results = useQuery({
    queryKey: ['search', term],
    queryFn: ({ signal }) => endpoints.searchBooks(term, signal),
    enabled: open && mode === 'search' && term.length >= 2 && !isbn,
  })
  const close = () => {
    setMode('search')
    onClose()
  }
  const lookup = useMutation({
    mutationFn: (code: string) => endpoints.bookByIsbn(code),
    onSuccess: (book, code) => {
      rememberScan(code, book)
      close()
      navigate(`/books/${book.id}`)
    },
  })
  const lookupError = lookup.isError ? (lookup.error instanceof ApiError && lookup.error.status === 404 ? t.add.notFound : errorMessage(lookup.error)) : ''

  const modeButton = (value: Mode, label: string, Icon: typeof SearchIcon) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => {
        lookup.reset()
        setMode(value)
      }}
      className="flex flex-1 flex-col items-center gap-1.5 text-sm font-semibold text-ink-muted aria-pressed:text-accent"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-surface-2 transition-colors [[aria-pressed=true]>&]:bg-accent-soft">
        <Icon />
      </span>
      {label}
    </button>
  )

  return (
    <Sheet open={open} onClose={close} title={t.add.title}>
      <div className="flex flex-col gap-4">
        <div className="flex">
          {modeButton('search', t.search.title, SearchIcon)}
          {modeButton('scan', t.add.scan, BarcodeIcon)}
          {modeButton('history', t.add.history, ClockIcon)}
        </div>

        {mode === 'search' && (
          <>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.add.placeholder}
              aria-label={t.add.placeholder}
              enterKeyHint="search"
              data-autofocus
              className="min-h-12 w-full rounded-full bg-surface-2 px-5 outline-none placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-accent"
            />
            {isbn ? (
              <Button onClick={() => lookup.mutate(isbn)} disabled={lookup.isPending}>{lookup.isPending ? t.add.looking : `${t.add.find}: ${isbn}`}</Button>
            ) : results.isFetching && !results.data ? (
              <div>{[0, 1, 2].map((i) => <BookRowSkeleton key={i} />)}</div>
            ) : (
              // Any click on a result navigates; closing the sheet lets the book page show
              <ul onClick={close} className="-mx-5">
                {results.data?.slice(0, 15).map((book) => (
                  <li key={book.id} className="border-b border-line pb-3 last:border-0">
                    <BookRow book={book} />
                    <div className="px-5"><ShelfButton bookId={book.id} title={book.title} /></div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {mode === 'scan' && open && <BarcodeScanner busy={lookup.isPending} onIsbn={(code) => lookup.mutate(code)} />}
        {mode === 'history' && <ScanHistory onPick={close} />}

        {lookup.isPending && mode === 'scan' && <p aria-live="polite" className="text-center text-ink-muted">{t.add.looking}</p>}
        {lookupError && <p role="alert" className="text-center text-sm text-accent">{lookupError}</p>}

        <div className="flex flex-col gap-1 border-t border-line pt-3">
          <Link to="/books/new" onClick={close} className="flex min-h-11 items-center gap-2 font-semibold text-accent"><PlusIcon /> {t.add.manual}</Link>
          <Link to="/search?tab=people" onClick={close} className="flex min-h-11 items-center gap-2 font-semibold text-forest"><SearchIcon /> {t.add.people}</Link>
        </div>
      </div>
    </Sheet>
  )
}

function ScanHistory({ onPick }: { onPick: () => void }) {
  const [scans] = useState(readScans)
  if (scans.length === 0) return <p className="py-6 text-center text-ink-muted">{t.add.historyEmpty}</p>
  return (
    <ul onClick={onPick} className="-mx-5">
      {scans.map((s) => (
        <li key={s.book.id}><BookRow book={s.book}><span className="text-sm text-ink-muted">ISBN {s.isbn}</span></BookRow></li>
      ))}
    </ul>
  )
}
