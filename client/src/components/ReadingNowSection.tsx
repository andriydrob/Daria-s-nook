import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { t } from '../i18n/uk'
import { authorsLine } from '../lib/format'
import { Avatar } from './Avatar'
import { BookCover } from './BookCover'
import { Elapsed } from './Elapsed'
import { CheckIcon } from './icons'

/** Top of the home screen: your own running timer, then friends who are reading right now. */
export function ReadingNowSection() {
  const active = useQuery({ queryKey: keys.activeSession, queryFn: endpoints.activeSession })
  const now = useQuery({ queryKey: keys.readingNow, queryFn: endpoints.readingNow, refetchInterval: 60_000 })
  const friends = now.data ?? []
  if (!active.data && friends.length === 0) return null

  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      {active.data && (
        <Link
          to={`/books/${active.data.book.id}/read`}
          viewTransition
          className="flex items-center gap-4 rounded-card bg-forest p-4 text-white shadow-soft active:scale-[0.99]"
        >
          <BookCover title={active.data.book.title} author={authorsLine(active.data.book.authors)} url={active.data.book.coverUrl} className="w-12" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm opacity-80">{t.feed.youAreReading}</span>
            <span className="block truncate font-serif text-lg font-semibold">{active.data.book.title}</span>
          </span>
          <Elapsed since={active.data.startedAt} className="font-serif text-xl font-semibold" />
        </Link>
      )}

      {friends.length > 0 && (
        <section aria-labelledby="reading-now">
          <h2 id="reading-now" className="mb-2 flex items-center gap-2 text-lg font-semibold">
            <span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
            {t.feed.readingNow}
          </h2>
          {/* Horizontal cards with scroll snapping, like stories */}
          <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
            {friends.map((item) => (
              <li key={item.sessionId} className="w-[85%] max-w-sm shrink-0 snap-start rounded-card bg-surface p-4 shadow-soft">
                <Link to={`/u/${item.user.username}`} viewTransition className="flex items-center gap-3">
                  <Avatar name={item.user.displayName} url={item.user.avatarUrl} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.user.displayName}</span>
                    <Elapsed since={item.startedAt} className="text-sm font-semibold text-accent" />
                  </span>
                </Link>
                <Link to={`/books/${item.book.id}`} viewTransition className="mt-3 flex gap-3">
                  <BookCover title={item.book.title} author={authorsLine(item.book.authors)} url={item.book.coverUrl} className="w-20" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-serif font-semibold">{item.book.title}</span>
                    <span className="block truncate text-sm text-ink-muted">{authorsLine(item.book.authors)}</span>
                    {item.description && <span className="mt-1 line-clamp-3 text-sm text-ink-muted">{item.description}</span>}
                  </span>
                </Link>
                <WantToRead bookId={item.book.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function WantToRead({ bookId }: { bookId: string }) {
  const queryClient = useQueryClient()
  const [added, setAdded] = useState(false)
  const save = useMutation({
    mutationFn: () => endpoints.saveShelfEntry(bookId, { status: 'want_to_read' }),
    onSuccess: () => {
      setAdded(true)
      queryClient.invalidateQueries({ queryKey: keys.myShelf })
    },
  })
  return (
    <button
      type="button"
      onClick={() => save.mutate()}
      disabled={added || save.isPending}
      className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink font-semibold text-bg disabled:bg-surface-2 disabled:text-ink-muted"
    >
      {added ? <><CheckIcon /> {t.feed.added}</> : t.feed.wantToRead}
    </button>
  )
}
