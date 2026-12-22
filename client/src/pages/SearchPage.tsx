import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { endpoints } from '../api/endpoints'
import { BookRow, BookRowSkeleton } from '../components/BookRow'
import { ShelfButton } from '../components/ShelfButton'
import { buttonClass } from '../components/buttonStyles'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { PlusIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { SegmentedControl } from '../components/SegmentedControl'
import { TextField } from '../components/TextField'
import { UserRow } from '../components/UserRow'
import { t } from '../i18n/uk'
import { useDebouncedValue } from '../lib/useDebouncedValue'

type Tab = 'books' | 'people'
const tabs = Object.entries(t.search.tabs) as [Tab, string][]

export function SearchPage() {
  // Query and tab live in the URL: going back from a book returns to the same results
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const tab: Tab = params.get('tab') === 'people' ? 'people' : 'books'
  const update = (next: { q?: string; tab?: Tab }) =>
    setParams((p) => {
      if (next.q !== undefined) p.set('q', next.q)
      if (next.tab) p.set('tab', next.tab)
      return p
    }, { replace: true })

  const term = useDebouncedValue(q.trim())
  const enabled = term.length >= 2

  // TanStack passes an AbortSignal: a request for an outdated term is cancelled when typing continues
  const books = useQuery({
    queryKey: ['search', term],
    queryFn: ({ signal }) => endpoints.searchBooks(term, signal),
    enabled: enabled && tab === 'books',
    staleTime: 5 * 60_000,
  })
  const people = useQuery({
    queryKey: ['users', term],
    queryFn: ({ signal }) => endpoints.searchUsers(term, signal),
    enabled: enabled && tab === 'people',
  })
  const active = tab === 'books' ? books : people

  return (
    <>
      <PageHeader title={t.search.title}>
        <div className="mt-3 flex flex-col gap-3">
          <SegmentedControl name="search-tab" label={t.search.title} value={tab} options={tabs} onChange={(v) => update({ tab: v })} />
          <TextField
            label={t.search.title}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder={tab === 'books' ? t.search.placeholderBooks : t.search.placeholderPeople}
            value={q}
            onChange={(e) => update({ q: e.target.value })}
            className="[&>label]:sr-only"
          />
        </div>
      </PageHeader>

      <section aria-live="polite" aria-busy={active.isFetching}>
        {!enabled ? (
          <EmptyState title={tab === 'books' ? t.search.hint : t.search.peopleHint} text={tab === 'books' ? t.search.hintText : undefined} />
        ) : active.isPending ? (
          [0, 1, 2, 3].map((i) => <BookRowSkeleton key={i} />)
        ) : active.isError ? (
          <ErrorState error={active.error} onRetry={() => active.refetch()} />
        ) : tab === 'people' ? (
          people.data?.length ? people.data.map((u) => <UserRow key={u.id} user={u} />) : <EmptyState title={t.search.nothing} />
        ) : books.data?.length ? (
          <ul>
            {books.data.map((book) => (
              <li key={book.id} className="border-b border-line pb-3 last:border-0">
                <BookRow book={book}>
                  <span className="mt-1 inline-block rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-ink-muted">{t.search.sources[book.source]}</span>
                </BookRow>
                <div className="px-5"><ShelfButton bookId={book.id} title={book.title} /></div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={t.search.nothing} text={t.search.nothingText} />
        )}
      </section>

      {tab === 'books' && (
        <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
          <p className="text-ink-muted">{t.search.notFoundCta}</p>
          <Link to="/books/new" viewTransition className={buttonClass('secondary')}>
            <PlusIcon /> {t.search.addOwn}
          </Link>
        </div>
      )}
    </>
  )
}
