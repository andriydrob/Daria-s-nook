import type { BookDetails, BookReading, ReadingSession } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { BookCover } from '../components/BookCover'
import { Button } from '../components/Button'
import { Elapsed } from '../components/Elapsed'
import { ErrorState } from '../components/ErrorState'
import { PageHeader } from '../components/PageHeader'
import { Sheet } from '../components/Sheet'
import { Skeleton } from '../components/Skeleton'
import { FormError, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { authorsLine, formatDate, localDay } from '../lib/format'

/** Reading screen: progress, a start/stop timer and the diary of past sittings. */
export function ReadingPage() {
  const { id = '' } = useParams()
  const book = useQuery({ queryKey: keys.book(id), queryFn: () => endpoints.book(id) })
  const reading = useQuery({ queryKey: keys.bookReading(id), queryFn: () => endpoints.bookReading(id) })

  if (book.isPending || reading.isPending) {
    return (
      <>
        <PageHeader title={t.reading.read} back />
        <div aria-busy="true" className="flex flex-col items-center gap-4 px-5">
          <Skeleton className="aspect-[2/3] w-36" />
          <Skeleton className="h-12 w-28" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="size-24 rounded-full" />
        </div>
      </>
    )
  }
  if (book.isError || reading.isError) {
    return (
      <>
        <PageHeader title={t.reading.read} back />
        <ErrorState error={book.error ?? reading.error} onRetry={() => { book.refetch(); reading.refetch() }} />
      </>
    )
  }
  return <Reading book={book.data} reading={reading.data} />
}

function Reading({ book, reading }: { book: BookDetails; reading: BookReading }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [stopping, setStopping] = useState(false)
  const [justFinished, setJustFinished] = useState(false)

  const { totalPages: total, currentPage: current, active } = reading
  const activeHere = active?.book.id === book.id
  const percent = total ? Math.min(100, Math.round((current / total) * 100)) : null
  const minutesLeft = total && reading.pagesPerHour ? Math.ceil(((total - current) / reading.pagesPerHour) * 60) : null

  // A started/stopped timer changes progress, stats, the shelf and the book's status at once
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: keys.reading })
    queryClient.invalidateQueries({ queryKey: keys.myShelf })
    queryClient.invalidateQueries({ queryKey: keys.book(book.id), exact: true })
  }
  const start = useMutation({ mutationFn: () => endpoints.startSession(book.id), onSuccess: refresh })

  return (
    <>
      <PageHeader title={book.title} back />
      <div className="flex flex-col gap-6 px-5 pb-10">
        <section aria-label={t.reading.read} className="flex flex-col items-center gap-4 text-center">
          <div className="relative">
            <div aria-hidden="true" className="absolute -inset-8 rounded-full bg-accent-soft/70 blur-2xl" />
            <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="relative w-36" />
          </div>

          {total ? (
            <div className="w-full max-w-sm">
              <p className="font-serif text-5xl font-semibold tabular-nums">{t.reading.progress(percent!)}</p>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={current} aria-valuetext={t.reading.pageOf(current, total)} className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-2 text-sm text-ink-muted">
                {t.reading.pageOf(current, total)}
                {minutesLeft !== null && minutesLeft > 0 && <> · {t.reading.left(minutesLeft)}</>}
              </p>
            </div>
          ) : (
            <TotalPagesForm book={book} status={reading.status} onSaved={refresh} />
          )}

          {active && !activeHere ? (
            <p className="rounded-card bg-surface-2 p-4 text-sm">
              {t.reading.otherBook(active.book.title)}{' '}
              <Link to={`/books/${active.book.id}/read`} viewTransition className="font-semibold text-accent">{t.reading.openOther}</Link>
            </p>
          ) : (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => (activeHere ? setStopping(true) : start.mutate())}
                disabled={start.isPending}
                aria-label={activeHere ? t.reading.stop : t.reading.start}
                className="flex size-24 items-center justify-center rounded-full border-4 border-ink/15 bg-surface shadow-soft transition-transform active:scale-95 disabled:opacity-60"
              >
                {/* Record-button metaphor: a circle to start, a square to stop */}
                <span className={`bg-accent transition-all duration-300 ${activeHere ? 'size-9 rounded-lg' : 'size-16 rounded-full'}`} />
              </button>
              {activeHere && <Elapsed since={active.startedAt} className="font-serif text-2xl font-semibold text-accent" />}
            </div>
          )}
          {!active && <p className="text-sm text-ink-muted">{t.reading.start}</p>}
          <FormError message={start.isError ? errorMessage(start.error) : undefined} />

          {justFinished && reading.status !== 'read' && (
            <div className="w-full rounded-card bg-forest-soft p-4 text-forest">
              <p className="font-semibold">{t.reading.finishedTitle}</p>
              <Button
                className="mt-3 w-full"
                onClick={async () => {
                  await endpoints.saveShelfEntry(book.id, { status: 'read' })
                  refresh()
                  navigate(`/books/${book.id}`, { replace: true })
                }}
              >
                {t.reading.markRead}
              </Button>
            </div>
          )}
        </section>

        <Diary sessions={reading.sessions} total={total} />
      </div>

      {activeHere && (
        <StopSheet
          open={stopping}
          sessionId={active.id}
          startPage={active.startPage}
          total={total}
          onClose={() => setStopping(false)}
          onDone={(endPage) => {
            setStopping(false)
            if (total && endPage >= total) setJustFinished(true)
            refresh()
          }}
        />
      )}
    </>
  )
}

/** Asked once per book: Gutenberg and many catalog books don't know their page count, and editions differ. */
function TotalPagesForm({ book, status, onSaved }: { book: BookDetails; status: BookReading['status']; onSaved: () => void }) {
  const [value, setValue] = useState('')
  const save = useMutation({
    mutationFn: (totalPages: number) => endpoints.saveShelfEntry(book.id, { status: status ?? 'reading', totalPages }),
    onSuccess: onSaved,
  })
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (Number(value) > 0) save.mutate(Number(value))
      }}
      className="flex w-full max-w-sm items-end gap-2 text-left"
    >
      <TextField
        label={t.reading.askTotal}
        hint={t.reading.askTotalHint}
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
        inputMode="numeric"
        className="flex-1"
        error={save.isError ? errorMessage(save.error) : undefined}
      />
      <Button type="submit" disabled={!value || save.isPending} className="mb-6">{t.common.save}</Button>
    </form>
  )
}

type StopProps = { open: boolean; sessionId: string; startPage: number; total: number | null; onClose: () => void; onDone: (endPage: number) => void }

function StopSheet({ open, sessionId, startPage, total, onClose, onDone }: StopProps) {
  const [page, setPage] = useState(String(startPage))
  const finish = useMutation({ mutationFn: (endPage: number) => endpoints.finishSession(sessionId, endPage), onSuccess: (_, endPage) => onDone(endPage) })
  const discard = useMutation({ mutationFn: () => endpoints.cancelSession(sessionId), onSuccess: () => onDone(startPage) })

  return (
    <Sheet open={open} onClose={onClose} title={t.reading.whereStopped}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          finish.mutate(Number(page))
        }}
        className="flex flex-col gap-4"
      >
        {/* inputMode=numeric opens the phone's number pad: same as a custom keypad, but accessible and familiar */}
        <label className="flex flex-col items-center gap-1">
          <span className="text-sm text-ink-muted">{t.reading.pageLabel}{total ? ` (${startPage}–${total})` : ''}</span>
          <input
            value={page}
            onChange={(e) => setPage(e.target.value.replace(/\D/g, '').slice(0, 5))}
            inputMode="numeric"
            data-autofocus
            aria-invalid={finish.isError}
            className="w-48 rounded-2xl bg-surface-2 py-3 text-center font-serif text-5xl font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <FormError message={finish.isError ? errorMessage(finish.error) : undefined} />
        <Button type="submit" disabled={!page || finish.isPending}>{finish.isPending ? t.common.saving : t.common.save}</Button>
        <Button variant="ghost" onClick={() => discard.mutate()} disabled={discard.isPending}>{t.reading.discard}</Button>
      </form>
    </Sheet>
  )
}

type DiaryDay = { day: string; minutes: number; pages: number; speedMinutes: number; speedPages: number }

function Diary({ sessions, total }: { sessions: ReadingSession[]; total: number | null }) {
  const days: DiaryDay[] = []
  for (const s of sessions) {
    const day = localDay(s.startedAt)
    let entry = days.at(-1)
    if (entry?.day !== day) days.push((entry = { day, minutes: 0, pages: 0, speedMinutes: 0, speedPages: 0 }))
    entry.minutes += s.minutes
    entry.pages += s.endPage - s.startPage
    // Same rule as the server's speed: only sittings of a minute or more count
    if (s.minutes >= 1) {
      entry.speedMinutes += s.minutes
      entry.speedPages += s.endPage - s.startPage
    }
  }
  const [[today, yesterday]] = useState(() => [localDay(new Date()), localDay(new Date(Date.now() - 86_400_000))])
  const label = (day: string) =>
    day === today ? t.reading.today : day === yesterday ? t.reading.yesterday : formatDate(`${day}T12:00:00`, { day: 'numeric', month: 'long' })

  return (
    <section aria-labelledby="diary" className="rounded-card bg-surface p-5 shadow-soft">
      <h2 id="diary" className="mb-3 text-xl font-semibold">{t.reading.diary}</h2>
      {days.length === 0 ? (
        <p className="text-ink-muted">{t.reading.diaryEmpty}</p>
      ) : (
        <ol className="flex flex-col">
          {days.map((d) => (
            <li key={d.day} className="relative border-l-2 border-line pb-5 pl-5 last:pb-0">
              <span aria-hidden="true" className="absolute top-1.5 -left-[7px] size-3 rounded-full border-2 border-accent bg-surface" />
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">{label(d.day)}</h3>
                <span className="text-sm text-ink-muted">{t.reading.pages(d.pages)}</span>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-muted">
                {total ? <strong className="font-serif text-lg text-ink">+{Math.round((d.pages / total) * 1000) / 10}%</strong> : null}
                <span>{t.reading.minutes(d.minutes)}</span>
                {d.speedMinutes > 0 && d.speedPages > 0 && <span>{t.reading.speed(Math.round((d.speedPages / d.speedMinutes) * 60))}</span>}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
