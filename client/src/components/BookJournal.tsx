import type { BookDetails, BookNote, BookReading, ReadingSession } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { endpoints, keys } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { locale } from '../i18n/lang'
import { formatDate, localDay } from '../lib/format'
import { animalFor, EPISODE_MINUTES, finishForecast, styleFor, timeOfDayFor, WORDS_PER_PAGE } from '../lib/readerProfile'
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
        {tab === 'analytics' && <Analytics reading={reading} title={book.title} />}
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
function Analytics({ reading, title }: { reading: BookReading; title: string }) {
  const { sessions } = reading
  if (sessions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-6 text-center">
        <span aria-hidden="true" className="text-5xl">🥚</span>
        <p className="font-serif text-lg font-semibold">{t.reading.analyticsEmptyTitle}</p>
        <p className="max-w-xs text-sm text-ink-muted">{t.reading.analyticsEmptyText}</p>
      </div>
    )
  }
  const minutes = sessions.reduce((sum, s) => sum + s.minutes, 0)
  const pages = sessions.reduce((sum, s) => sum + s.endPage - s.startPage, 0)
  const timeOfDay = timeOfDayFor(sessions)
  const style = styleFor(sessions)
  const pagesLeft = reading.totalPages ? reading.totalPages - reading.currentPage : 0
  const forecast = reading.status === 'reading' ? finishForecast(sessions, pagesLeft) : null
  const episodes = Math.floor(minutes / EPISODE_MINUTES)
  const badges = [timeOfDay && t.reading.profile.timeOfDay[timeOfDay], style && t.reading.profile.style[style]].filter((b) => !!b)

  return (
    <div className="flex flex-col gap-3">
      <AnimalCard pagesPerHour={reading.pagesPerHour} title={title} />

      {badges.length > 0 && (
        <ul className="grid grid-cols-2 gap-2">
          {badges.map((b) => (
            <li key={b.name} className="flex flex-col gap-0.5 rounded-2xl bg-surface-2 p-3">
              <span className="text-2xl" aria-hidden="true">{b.emoji}</span>
              <span className="font-semibold">{b.name}</span>
              <span className="text-xs text-ink-muted">{b.text}</span>
            </li>
          ))}
        </ul>
      )}

      <section className="rounded-2xl bg-surface-2 p-3">
        <h4 className="mb-1 text-sm font-semibold text-ink-muted">{t.reading.profile.inNumbers}</h4>
        <ul className="flex flex-col gap-1 text-sm">
          {pages > 0 && <li>{t.reading.profile.words(new Intl.NumberFormat(locale).format(pages * WORDS_PER_PAGE))}</li>}
          {episodes > 0 && <li>{t.reading.profile.episodes(episodes)}</li>}
          {forecast && <li>{t.reading.profile.forecast(formatDate(forecast.toISOString(), { day: 'numeric', month: 'long' }))}</li>}
        </ul>
      </section>

      {reading.status === 'read' && <FinishedStats reading={reading} minutes={minutes} />}
      <FactCard seed={sessions.length} />
    </div>
  )
}

/** The reading animal. A tap makes it hop and say another line, which is half the fun. */
function AnimalCard({ pagesPerHour, title }: { pagesPerHour: number | null; title: string }) {
  const [line, setLine] = useState(0)
  const [hops, setHops] = useState(0)
  if (!pagesPerHour) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-accent-soft p-4">
        <span aria-hidden="true" className="text-5xl">🥚</span>
        <div>
          <p className="font-semibold">{t.reading.profile.measuring}</p>
          <p className="text-sm text-ink-muted">{t.reading.profile.measuringText}</p>
        </div>
      </div>
    )
  }
  const animal = t.reading.profile.animals[animalFor(pagesPerHour)]
  // The link goes inside the text: with a separate `url`, many iOS apps (Telegram, Instagram, Notes) keep only the link
  const share = () => {
    const text = t.reading.profile.shareText(animal.emoji, animal.name, title, pagesPerHour, animal.lines[line]!)
    void navigator.share?.({ text: `${text}\n${window.location.origin}` }).catch(() => {})
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-gradient-to-br from-accent-soft to-forest-soft p-4">
      <p className="text-sm font-semibold text-ink-muted">{t.reading.profile.title}</p>
      <div className="flex items-center gap-4">
        <button
          type="button"
          aria-label={t.reading.profile.tapHint}
          onClick={() => {
            setLine((i) => (i + 1) % animal.lines.length)
            setHops((n) => n + 1)
          }}
          className="flex size-20 shrink-0 items-center justify-center rounded-full bg-surface text-5xl shadow-soft active:scale-95"
        >
          {/* A new key restarts the hop animation on every tap */}
          <span key={hops} aria-hidden="true" className={hops ? 'nook-hop' : ''}>{animal.emoji}</span>
        </button>
        <div className="min-w-0">
          <p className="font-serif text-2xl font-semibold">{animal.name}</p>
          <p className="text-sm font-semibold text-forest">{t.reading.profile.speed(pagesPerHour)}</p>
        </div>
      </div>
      <p aria-live="polite" className="leading-snug">«{animal.lines[line]}»</p>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-ink-muted">{t.reading.profile.tapHint}</span>
        {'share' in navigator && (
          <button type="button" onClick={share} className="min-h-11 rounded-full bg-surface px-4 text-sm font-semibold active:bg-surface-2">
            {t.reading.profile.share}
          </button>
        )}
      </div>
    </div>
  )
}

function FactCard({ seed }: { seed: number }) {
  const facts = t.reading.profile.facts
  const [index, setIndex] = useState(seed % facts.length)
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line p-3">
      <h4 className="text-sm font-semibold text-ink-muted">💡 {t.reading.profile.factTitle}</h4>
      <p aria-live="polite" className="leading-snug">{facts[index]}</p>
      <button type="button" onClick={() => setIndex((i) => (i + 1) % facts.length)} className="min-h-11 self-start rounded-full bg-surface-2 px-4 text-sm font-semibold active:scale-95">
        {t.reading.profile.nextFact}
      </button>
    </section>
  )
}

/** The finished book's story: time, days and sittings it took. */
function FinishedStats({ reading, minutes }: { reading: BookReading; minutes: number }) {
  const { sessions } = reading
  // Sessions come newest first
  const first = sessions.at(-1)!
  const last = sessions[0]!
  const days = Math.max(1, Math.round((Date.parse(localDay(last.endedAt)) - Date.parse(localDay(first.startedAt))) / 86_400_000) + 1)
  const stats = [
    { value: t.reading.minutes(minutes), label: t.reading.totalTime },
    { value: String(days), label: t.reading.daysSpan },
    { value: String(sessions.length), label: t.reading.sittings },
    { value: reading.pagesPerHour ? String(reading.pagesPerHour) : '—', label: t.reading.avgSpeed },
  ]
  return (
    <>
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
    </>
  )
}

function ReviewTab({ book }: { book: BookDetails }) {
  const { user } = useAuth()
  const reviews = useQuery({ queryKey: keys.reviews(book.id), queryFn: () => endpoints.reviews(book.id) })
  if (reviews.isPending) return <Skeleton className="h-28" />
  return <MyReview book={book} review={reviews.data?.find((r) => r.user.id === user?.id)} />
}
