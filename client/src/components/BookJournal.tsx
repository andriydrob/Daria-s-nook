import type { BookDetails, BookNote, BookReading, ReadingSession } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { endpoints, keys } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { formatDate, localDay } from '../lib/format'
import { uploadImage } from '../lib/images'
import { MyReview } from '../pages/BookPage'
import { Button } from './Button'
import { buttonClass } from './buttonStyles'
import { ChartIcon, ChatIcon, ClockIcon, ImageIcon, NoteIcon } from './icons'
import { Skeleton } from './Skeleton'
import { FormError, TextArea } from './TextField'

type Tab = 'diary' | 'notes' | 'analytics' | 'review'
type Props = { book: BookDetails; reading: BookReading }

/** The card under the timer: diary, private notes, the book's analytics and the reader's review, as tabs. */
export function BookJournal({ book, reading }: Props) {
  const [tab, setTab] = useState<Tab>('diary')
  const id = useId()
  // Notes are fetched here too, so the tab title can show how many there are
  const notes = useQuery({ queryKey: keys.notes(book.id), queryFn: () => endpoints.notes(book.id) })

  const tabs: { key: Tab; title: string; icon: ReactNode }[] = [
    { key: 'diary', title: t.reading.diary, icon: <ClockIcon /> },
    { key: 'notes', title: t.reading.notes(notes.data?.length ?? 0), icon: <NoteIcon /> },
    { key: 'analytics', title: t.reading.analytics, icon: <ChartIcon /> },
    { key: 'review', title: t.reading.review, icon: <ChatIcon /> },
  ]
  const current = tabs.find((x) => x.key === tab)!

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-card bg-surface p-5 shadow-soft">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="text-xl font-semibold">{current.title}</h2>
        <div role="tablist" aria-label={t.reading.tabs} className="-mr-2 flex">
          {tabs.map((x) => (
            <button
              key={x.key}
              type="button"
              role="tab"
              id={`${id}-${x.key}`}
              aria-selected={tab === x.key}
              aria-controls={`${id}-panel`}
              aria-label={x.title}
              onClick={() => setTab(x.key)}
              className={`flex size-11 items-center justify-center rounded-xl transition-colors ${tab === x.key ? 'bg-accent-soft text-accent' : 'text-ink-muted active:bg-surface-2'}`}
            >
              {x.icon}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
        {tab === 'diary' && <Diary sessions={reading.sessions} total={reading.totalPages} />}
        {tab === 'notes' && <Notes bookId={book.id} notes={notes.data} pending={notes.isPending} />}
        {tab === 'analytics' && <Analytics reading={reading} />}
        {tab === 'review' && <ReviewTab book={book} />}
      </div>
    </section>
  )
}

type DiaryDay = { day: string; minutes: number; pages: number; sessions: ReadingSession[] }

const clock = (iso: string) => formatDate(iso, { hour: '2-digit', minute: '2-digit' })

/** Reading sessions grouped by day: the day's totals on top, then every sitting on its own line. */
function Diary({ sessions, total }: { sessions: ReadingSession[]; total: number | null }) {
  const days: DiaryDay[] = []
  for (const s of sessions) {
    const day = localDay(s.startedAt)
    let entry = days.at(-1)
    if (entry?.day !== day) days.push((entry = { day, minutes: 0, pages: 0, sessions: [] }))
    entry.minutes += s.minutes
    entry.pages += s.endPage - s.startPage
    entry.sessions.push(s)
  }
  const [[today, yesterday]] = useState(() => [localDay(new Date()), localDay(new Date(Date.now() - 86_400_000))])
  const label = (day: string) =>
    day === today ? t.reading.today : day === yesterday ? t.reading.yesterday : formatDate(`${day}T12:00:00`, { day: 'numeric', month: 'long' })
  const percent = (pages: number) => (total ? `+${Math.round((pages / total) * 1000) / 10}%` : null)

  if (days.length === 0) return <p className="text-ink-muted">{t.reading.diaryEmpty}</p>
  return (
    <ol className="flex flex-col">
      {days.map((d) => (
        <li key={d.day} className="relative border-l-2 border-line pb-5 pl-5 last:pb-0">
          <span aria-hidden="true" className="absolute top-1.5 -left-[7px] size-3 rounded-full border-2 border-accent bg-surface" />
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-semibold">{label(d.day)}</h3>
            <span className="text-sm text-ink-muted">
              {t.reading.pages(d.pages)} · {t.reading.minutes(d.minutes)}
            </span>
          </div>
          {/* Oldest first inside a day, so the sittings read like a timeline */}
          <ol aria-label={t.reading.sessionsCount(d.sessions.length)} className="mt-2 flex flex-col gap-2">
            {d.sessions.toReversed().map((s) => {
              const pages = s.endPage - s.startPage
              return (
                <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold tabular-nums">{clock(s.startedAt)} – {clock(s.endedAt)}</p>
                    <p className="text-sm text-ink-muted tabular-nums">
                      {t.reading.sessionPages(s.startPage, s.endPage)} · {t.reading.minutes(s.minutes)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-serif text-lg font-semibold text-ink">{percent(pages) ?? `+${pages}`}</p>
                    <p className="text-xs text-ink-muted">{t.reading.pages(pages)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        </li>
      ))}
    </ol>
  )
}

function Notes({ bookId, notes, pending }: { bookId: string; notes: BookNote[] | undefined; pending: boolean }) {
  const queryClient = useQueryClient()
  const fileId = useId()
  const [writing, setWriting] = useState(false)
  const [body, setBody] = useState('')
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.notes(bookId) })

  const add = useMutation({
    mutationFn: (note: { body?: string; imageUrl?: string }) => endpoints.addNote(bookId, note),
    onSuccess: () => {
      setBody('')
      setWriting(false)
      refresh()
    },
  })
  // Page photos need to stay readable, so they're kept larger than avatars
  const addPhoto = useMutation({
    mutationFn: async (file: File) => add.mutateAsync({ imageUrl: await uploadImage('notes', file, 1280) }),
  })
  const remove = useMutation({ mutationFn: endpoints.deleteNote, onSuccess: refresh })
  const error = add.error ?? addPhoto.error ?? remove.error

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" className="gap-2 px-3 text-sm" onClick={() => setWriting((w) => !w)} aria-expanded={writing}>
          <NoteIcon className="size-5" /> {t.reading.addText}
        </Button>
        <label htmlFor={fileId} aria-busy={addPhoto.isPending} className={`${buttonClass('secondary')} cursor-pointer gap-2 px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-accent ${addPhoto.isPending ? 'animate-pulse' : ''}`}>
          <ImageIcon className="size-5" /> {t.reading.addPhoto}
        </label>
        <input
          id={fileId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={addPhoto.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = '' // allow picking the same file again
            if (file) addPhoto.mutate(file)
          }}
        />
      </div>

      {writing && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            if (body.trim()) add.mutate({ body })
          }}
          className="flex flex-col gap-2"
        >
          <TextArea label={t.reading.addText} placeholder={t.reading.notePlaceholder} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} autoFocus />
          <Button type="submit" disabled={!body.trim() || add.isPending}>{add.isPending ? t.common.saving : t.common.save}</Button>
        </form>
      )}
      <FormError message={error ? errorMessage(error) : undefined} />

      {pending ? (
        <Skeleton className="h-20" />
      ) : notes?.length ? (
        <ul className="flex flex-col gap-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-2xl bg-surface-2 p-4">
              {n.imageUrl && <img src={n.imageUrl} alt={t.reading.notePhoto} loading="lazy" className="mb-2 max-h-80 w-full rounded-xl object-cover" />}
              {n.body && <p className="whitespace-pre-line">{n.body}</p>}
              <div className="mt-1 flex items-center justify-between text-sm text-ink-muted">
                <time dateTime={n.createdAt}>{formatDate(n.createdAt, { day: 'numeric', month: 'long' })}</time>
                <button type="button" className="min-h-11 px-2 font-semibold" disabled={remove.isPending} onClick={() => remove.mutate(n.id)}>
                  {t.common.delete}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        !writing && <p className="text-ink-muted">{t.reading.notesEmpty}</p>
      )}
    </div>
  )
}

/** The story of a finished book. Before that there's too little data to say anything useful. */
function Analytics({ reading }: { reading: BookReading }) {
  const { sessions } = reading
  if (reading.status !== 'read' || sessions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-6 text-center">
        <span aria-hidden="true" className="text-5xl">📖</span>
        <p className="font-serif text-lg font-semibold">{t.reading.analyticsEmptyTitle}</p>
        <p className="max-w-xs text-sm text-ink-muted">{t.reading.analyticsEmptyText}</p>
      </div>
    )
  }
  // Sessions come newest first
  const first = sessions.at(-1)!
  const last = sessions[0]!
  const minutes = sessions.reduce((sum, s) => sum + s.minutes, 0)
  const days = Math.max(1, Math.round((Date.parse(localDay(last.endedAt)) - Date.parse(localDay(first.startedAt))) / 86_400_000) + 1)
  const stats = [
    { value: t.reading.minutes(minutes), label: t.reading.totalTime },
    { value: String(days), label: t.reading.daysSpan },
    { value: String(sessions.length), label: t.reading.sittings },
    { value: reading.pagesPerHour ? String(reading.pagesPerHour) : '—', label: t.reading.avgSpeed },
  ]
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse rounded-2xl bg-surface-2 p-3">
            <dt className="text-sm text-ink-muted">{s.label}</dt>
            <dd className="font-serif text-2xl font-semibold text-forest">{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-ink-muted">
        {t.reading.startedOn(formatDate(first.startedAt, { day: 'numeric', month: 'long' }))} · {t.reading.finishedOn(formatDate(last.endedAt, { day: 'numeric', month: 'long' }))}
      </p>
    </div>
  )
}

function ReviewTab({ book }: { book: BookDetails }) {
  const { user } = useAuth()
  const reviews = useQuery({ queryKey: keys.reviews(book.id), queryFn: () => endpoints.reviews(book.id) })
  if (reviews.isPending) return <Skeleton className="h-28" />
  return <MyReview book={book} review={reviews.data?.find((r) => r.user.id === user?.id)} />
}
