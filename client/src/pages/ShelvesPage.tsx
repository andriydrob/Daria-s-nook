import type { ShelfStatus } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { endpoints, keys, type ShelfSort } from '../api/endpoints'
import { buttonClass } from '../components/buttonStyles'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { PageHeader } from '../components/PageHeader'
import { PullToRefresh } from '../components/PullToRefresh'
import { SegmentedControl } from '../components/SegmentedControl'
import { Shelf } from '../components/Shelf'
import { ShelfGrid, ShelfGridSkeleton } from '../components/ShelfGrid'
import { TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { useDebouncedValue } from '../lib/useDebouncedValue'

const statuses = Object.entries(t.shelf.status) as [ShelfStatus, string][]
const sorts = Object.entries(t.shelves.sorts) as [ShelfSort, string][]
const isStatus = (v: string | null): v is ShelfStatus => statuses.some(([s]) => s === v)
const isSort = (v: string | null): v is ShelfSort => sorts.some(([s]) => s === v)

export function ShelvesPage() {
  // Filters live in the URL: switching tabs is a back-able step, and a reload keeps the view
  const [params, setParams] = useSearchParams()
  const status = isStatus(params.get('status')) ? (params.get('status') as ShelfStatus) : 'reading'
  const sort = isSort(params.get('sort')) ? (params.get('sort') as ShelfSort) : 'recent'
  const q = params.get('q') ?? ''
  const term = useDebouncedValue(q.trim(), 250)
  const set = (key: string, value: string) => setParams((p) => (p.set(key, value), p), { replace: true })

  const shelf = useQuery({
    queryKey: [...keys.myShelf, status, sort, term],
    queryFn: () => endpoints.myShelf({ status, sort, q: term || undefined }),
    placeholderData: (previous) => previous, // keep showing books while the next filter loads
  })
  const queryClient = useQueryClient()
  const move = useMutation({
    mutationFn: ({ bookId, status: next }: { bookId: string; status: ShelfStatus }) => endpoints.saveShelfEntry(bookId, { status: next }),
    onSuccess: (_, { bookId }) => {
      queryClient.invalidateQueries({ queryKey: keys.myShelf })
      queryClient.invalidateQueries({ queryKey: keys.book(bookId), exact: true })
    },
  })

  return (
    <>
      <PageHeader title={t.shelves.title}>
        <div className="mt-3 flex flex-col gap-3">
          <SegmentedControl name="shelf-status" label={t.shelf.statusLabel} value={status} options={statuses} onChange={(v) => set('status', v)} />
          <div className="flex gap-2">
            <TextField label={t.shelves.searchPlaceholder} type="search" placeholder={t.shelves.searchPlaceholder} value={q} onChange={(e) => set('q', e.target.value)} className="flex-1 [&>label]:sr-only" />
            <label className="sr-only" htmlFor="shelf-sort">{t.shelves.sort}</label>
            {/* Native select: on phones it opens the system picker, which feels right at home */}
            <select id="shelf-sort" value={sort} onChange={(e) => set('sort', e.target.value)} className="min-h-12 rounded-2xl border border-line bg-surface-2 px-3 text-base text-ink">
              {sorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>
      </PageHeader>

      <PullToRefresh onRefresh={() => shelf.refetch()}>
        <div className="pt-2 pb-8" aria-busy={shelf.isFetching}>
          {shelf.isPending ? (
            <ShelfGridSkeleton />
          ) : shelf.isError ? (
            <ErrorState error={shelf.error} onRetry={() => shelf.refetch()} />
          ) : shelf.data.length ? (
            <ShelfGrid items={shelf.data} label={t.shelf.status[status]} onStatusChange={(bookId, next) => move.mutate({ bookId, status: next })} />
          ) : term ? (
            <EmptyState title={t.shelves.nothingFound} />
          ) : (
            <EmptyState
              illustration={
                <div aria-hidden="true" className="w-56">
                  <Shelf>
                    {/* Dashed "slot" where the first book will stand */}
                    <div className="mx-auto aspect-[2/3] w-20 rounded-md border-2 border-dashed border-line" />
                  </Shelf>
                </div>
              }
              title={t.shelves.emptyTitle}
              text={t.shelves.emptyText}
              action={<Link to="/search" viewTransition className={buttonClass()}>{t.shelves.emptyAction}</Link>}
            />
          )}
        </div>
      </PullToRefresh>
    </>
  )
}
