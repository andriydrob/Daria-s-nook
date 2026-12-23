import type { MonthDay, MonthStats } from '@shared/types'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { BookCover } from '../components/BookCover'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { BackIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { PullToRefresh } from '../components/PullToRefresh'
import { Skeleton } from '../components/Skeleton'
import { t } from '../i18n/uk'
import { authorsLine, formatDate, localDay } from '../lib/format'

// Ring colour around a day's cover by how long the reader read: the same four buckets as the legend
const buckets = ['ring-amber-400', 'ring-accent', 'ring-forest', 'ring-wood-dark'] as const
const legendDots = ['bg-amber-400', 'bg-accent', 'bg-forest', 'bg-wood-dark'] as const
const bucketOf = (minutes: number) => (minutes < 10 ? 0 : minutes < 30 ? 1 : minutes < 60 ? 2 : 3)

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Month view of reading: a calendar with the book of each day, totals and the books in progress. */
export function StatsPage() {
  const [params, setParams] = useSearchParams()
  const [thisMonth] = useState(() => localDay(new Date()).slice(0, 7))
  const requested = params.get('month')
  const month = requested && /^\d{4}-\d{2}$/.test(requested) ? requested : thisMonth
  const stats = useQuery({ queryKey: keys.month(month), queryFn: () => endpoints.monthStats(month), placeholderData: (previous) => previous })
  const go = (by: number) => setParams({ month: shiftMonth(month, by) }, { replace: true })
  const title = formatDate(`${month}-15T12:00:00`, { month: 'long', year: 'numeric' })

  const navButton = 'flex size-11 items-center justify-center rounded-full text-ink-muted active:bg-surface-2 disabled:opacity-30'
  return (
    <>
      <PageHeader title={t.stats.title} back>
        <div className="mt-2 flex items-center justify-between">
          <button type="button" onClick={() => go(-1)} aria-label={t.stats.prev} className={navButton}><BackIcon /></button>
          <h2 aria-live="polite" className="text-lg font-semibold first-letter:uppercase">{title}</h2>
          <button type="button" onClick={() => go(1)} disabled={month >= thisMonth} aria-label={t.stats.next} className={navButton}>
            <BackIcon className="rotate-180" />
          </button>
        </div>
      </PageHeader>
      <PullToRefresh onRefresh={() => stats.refetch()}>
        <div className="flex flex-col gap-5 px-4 pb-8">
          {stats.isPending ? (
            <Skeleton className="h-96" />
          ) : stats.isError ? (
            <ErrorState error={stats.error} onRetry={() => stats.refetch()} />
          ) : (
            <MonthView stats={stats.data} />
          )}
        </div>
      </PullToRefresh>
    </>
  )
}

function MonthView({ stats }: { stats: MonthStats }) {
  const { totals } = stats
  return (
    <>
      <dl className="grid grid-cols-3 gap-3">
        {([
          [totals.minutes, t.stats.minutes],
          [totals.pages, t.stats.pages],
          [totals.sessions, t.stats.sessions],
        ] as const).map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse rounded-card bg-surface p-4 shadow-soft">
            <dt className="text-sm text-ink-muted">{label}</dt>
            <dd className="font-serif text-2xl font-semibold text-forest tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <Calendar stats={stats} />

      {stats.books.length === 0 ? (
        <EmptyState title={t.stats.emptyTitle} text={t.stats.emptyText} />
      ) : (
        <section aria-labelledby="month-books" className="flex flex-col gap-3">
          <h2 id="month-books" className="text-xl font-semibold">{t.stats.booksTitle(stats.books.length)}</h2>
          {stats.books.map(({ book, minutes, currentPage, totalPages }) => {
            const percent = totalPages && currentPage !== null ? Math.min(100, Math.round((currentPage / totalPages) * 100)) : null
            return (
              <Link key={book.id} to={`/books/${book.id}/read`} viewTransition className="flex gap-4 rounded-card bg-surface p-4 shadow-soft active:bg-surface-2">
                <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-16" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="line-clamp-2 font-serif text-lg leading-snug font-semibold">{book.title}</p>
                  <p className="truncate text-sm text-ink-muted">{authorsLine(book.authors)}</p>
                  <p className="mt-1 text-sm text-ink-muted">{t.reading.minutes(minutes)}</p>
                  {percent !== null && (
                    <div className="mt-auto flex items-center gap-3 pt-2">
                      <div aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
                      </div>
                      <span className="text-sm tabular-nums">{percent}%</span>
                    </div>
                  )}
                </div>
              </Link>
            )
          })}
        </section>
      )}
    </>
  )
}

function Calendar({ stats }: { stats: MonthStats }) {
  const [y, m] = stats.month.split('-').map(Number) as [number, number]
  const daysInMonth = new Date(y, m, 0).getDate()
  const leading = (new Date(y, m - 1, 1).getDay() + 6) % 7 // Monday-first week
  const byDate = new Map(stats.days.map((d) => [d.date, d]))
  const [today] = useState(() => localDay(new Date()))

  return (
    <section aria-label={t.stats.title} className="rounded-card bg-surface p-4 shadow-soft">
      <div aria-hidden="true" className="mb-2 grid grid-cols-7 text-center text-xs font-semibold text-ink-muted">
        {t.stats.weekdays.map((d) => <span key={d}>{d}</span>)}
      </div>
      <ol className="grid grid-cols-7 gap-x-1 gap-y-2">
        {Array.from({ length: leading }, (_, i) => <li key={`pad-${i}`} aria-hidden="true" />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const date = `${stats.month}-${String(i + 1).padStart(2, '0')}`
          return <DayCell key={date} date={date} day={byDate.get(date)} isToday={date === today} isFuture={date > today} />
        })}
      </ol>
      <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-ink-muted">
        {t.stats.legend.map((label, i) => (
          <li key={label} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-2.5 rounded-full ${legendDots[i]}`} />{label}</li>
        ))}
      </ul>
    </section>
  )
}

function DayCell({ date, day, isToday, isFuture }: { date: string; day?: MonthDay; isToday: boolean; isFuture: boolean }) {
  const number = Number(date.slice(-2))
  const numberClass = `mx-auto flex size-7 items-center justify-center rounded-full text-sm tabular-nums ${
    isToday ? 'bg-accent font-semibold text-white' : isFuture ? 'text-ink-muted/50' : 'text-ink-muted'
  }`
  if (!day) {
    return (
      // No placeholder above the number: weeks without reading stay one line tall
      <li className="flex flex-col justify-end gap-1">
        <span className={numberClass}>{number}</span>
      </li>
    )
  }
  return (
    <li className="flex flex-col justify-end gap-1">
      <Link
        to={`/books/${day.book.id}/read`}
        viewTransition
        aria-label={t.stats.dayLabel(formatDate(`${date}T12:00:00`, { day: 'numeric', month: 'long' }), day.minutes, day.book.title)}
        className={`block overflow-hidden rounded-md ring-2 ring-offset-2 ring-offset-surface ${buckets[bucketOf(day.minutes)]}`}
      >
        <BookCover title={day.book.title} author="" url={day.book.coverUrl} className="w-full" />
      </Link>
      <span className={numberClass}>{number}</span>
    </li>
  )
}
