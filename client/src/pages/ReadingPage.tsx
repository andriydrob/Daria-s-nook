import type { ActiveSession, BookDetails, BookReading } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { BookJournal } from '../components/BookJournal'
import { Button } from '../components/Button'
import { Elapsed } from '../components/Elapsed'
import { ErrorState } from '../components/ErrorState'
import { BookInfoIcon } from '../components/icons'
import { OpenBook } from '../components/OpenBook'
import { PageHeader } from '../components/PageHeader'
import { Sheet } from '../components/Sheet'
import { Skeleton } from '../components/Skeleton'
import { FormError, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { authorsLine } from '../lib/format'

/** Reading screen: progress, a start/stop timer and the diary of past sittings. */
export function ReadingPage() {
  const { id = '' } = useParams()
  const book = useQuery({ queryKey: keys.book(id), queryFn: () => endpoints.book(id) })
  const reading = useQuery({ queryKey: keys.bookReading(id), queryFn: () => endpoints.bookReading(id) })

  if (book.isPending || reading.isPending) {
    return (
      <>
        <PageHeader title={book.data?.title ?? t.reading.read} back />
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
  const paused = activeHere && !!active.pausedAt
  const percent = total ? Math.min(100, Math.round((current / total) * 100)) : null
  const minutesLeft = total && reading.pagesPerHour ? Math.ceil(((total - current) / reading.pagesPerHour) * 60) : null

  // A started/stopped timer changes progress, stats, the shelf and the book's status at once
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: keys.reading })
    queryClient.invalidateQueries({ queryKey: keys.myShelf })
    queryClient.invalidateQueries({ queryKey: keys.book(book.id), exact: true })
  }
  // Timer taps update the screen at once and the server confirms afterwards: no waiting for the network
  const setActive = (next: (a: ActiveSession) => ActiveSession | null) =>
    queryClient.setQueryData<BookReading>(keys.bookReading(book.id), (r) => r && { ...r, active: r.active && next(r.active) })
  const now = () => new Date().toISOString()

  const start = useMutation({
    mutationFn: () => endpoints.startSession(book.id),
    onMutate: () =>
      queryClient.setQueryData<BookReading>(keys.bookReading(book.id), (r) =>
        r && { ...r, active: { id: '', startedAt: now(), pausedAt: null, pausedSeconds: 0, startPage: current, book, totalPages: total } },
      ),
    onSettled: refresh,
  })
  const pause = useMutation({
    mutationFn: (id: string) => endpoints.pauseSession(id),
    onMutate: () => setActive((a) => ({ ...a, pausedAt: now() })),
    onSettled: refresh,
  })
  const resume = useMutation({
    mutationFn: (id: string) => endpoints.resumeSession(id),
    onMutate: () =>
      setActive((a) => ({ ...a, pausedAt: null, pausedSeconds: a.pausedSeconds + (a.pausedAt ? (Date.now() - Date.parse(a.pausedAt)) / 1000 : 0) })),
    onSettled: refresh,
  })
  const timerError = start.error ?? pause.error ?? resume.error

  return (
    <>
      <PageHeader
        title={book.title}
        back
        action={
          <Link to={`/books/${book.id}`} viewTransition className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-sm font-semibold active:bg-line">
            <BookInfoIcon className="size-5" /> {t.reading.aboutBook}
          </Link>
        }
      />
      <div className="flex flex-col gap-6 px-5 pb-10">
        <section aria-label={t.reading.read} className="flex flex-col items-center gap-4 text-center">
          <div className="relative py-2">
            <div aria-hidden="true" className="absolute -inset-8 rounded-full bg-accent-soft/70 blur-2xl" />
            <OpenBook
              title={book.title}
              author={authorsLine(book.authors)}
              coverUrl={book.coverUrl}
              page={current}
              pose={activeHere ? (paused ? 'paused' : 'open') : 'closed'}
            />
          </div>

          {paused ? (
            <>
              <p className="sr-only">{t.reading.paused}</p>
              <Elapsed timer={active} className="font-serif text-6xl font-semibold text-ink-muted" />
              <div className="flex w-full max-w-sm flex-col gap-3">
                <Button onClick={() => resume.mutate(active.id)}>{t.reading.resume}</Button>
                <Button variant="secondary" onClick={() => setStopping(true)}>{t.reading.finish}</Button>
              </div>
            </>
          ) : (
            <>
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
                    onClick={() => (activeHere ? pause.mutate(active.id) : start.mutate())}
                    // The optimistic session has no id until the server answers
                    disabled={start.isPending}
                    aria-label={activeHere ? t.reading.stop : t.reading.start}
                    className="flex size-24 items-center justify-center rounded-full border-4 border-ink/15 bg-surface shadow-soft transition-transform active:scale-95"
                  >
                    {/* Record-button metaphor: a circle to start, a square to pause */}
                    <span className={`bg-accent transition-all duration-300 ${activeHere ? 'size-9 rounded-lg' : 'size-16 rounded-full'}`} />
                  </button>
                  {activeHere && <Elapsed timer={active} className="font-serif text-2xl font-semibold text-accent" />}
                </div>
              )}
              {!active && <p className="text-sm text-ink-muted">{t.reading.start}</p>}
            </>
          )}
          <FormError message={timerError ? errorMessage(timerError) : undefined} />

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

        <BookJournal book={book} reading={reading} />
      </div>

      {activeHere && active.id && (
        <StopSheet
          open={stopping}
          sessionId={active.id}
          startPage={active.startPage}
          total={total}
          onClose={() => setStopping(false)}
          onDone={(endPage, result) => {
            setStopping(false)
            // Put the answer in place right away so the book closes without waiting for a refetch
            if (result) queryClient.setQueryData(keys.bookReading(book.id), result)
            else setActive(() => null)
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

type StopProps = {
  open: boolean
  sessionId: string
  startPage: number
  total: number | null
  onClose: () => void
  onDone: (endPage: number, result: BookReading | null) => void
}

function StopSheet({ open, sessionId, startPage, total, onClose, onDone }: StopProps) {
  const [page, setPage] = useState(String(startPage))
  const finish = useMutation({ mutationFn: (endPage: number) => endpoints.finishSession(sessionId, endPage), onSuccess: (result, endPage) => onDone(endPage, result) })
  const discard = useMutation({ mutationFn: () => endpoints.cancelSession(sessionId), onSuccess: () => onDone(startPage, null) })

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
            // Typing replaces the suggested page instead of appending to it
            onFocus={(e) => e.currentTarget.select()}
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
