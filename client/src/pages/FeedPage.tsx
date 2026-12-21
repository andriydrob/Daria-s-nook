import type { FeedItem } from '@shared/types'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { Avatar } from '../components/Avatar'
import { BookCover } from '../components/BookCover'
import { Button } from '../components/Button'
import { buttonClass } from '../components/buttonStyles'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { InstallPrompt } from '../components/InstallPrompt'
import { PageHeader } from '../components/PageHeader'
import { PullToRefresh } from '../components/PullToRefresh'
import { ReadingNowSection } from '../components/ReadingNowSection'
import { Skeleton } from '../components/Skeleton'
import { Stars } from '../components/StarRating'
import { t } from '../i18n/uk'
import { authorsLine, timeAgo } from '../lib/format'

function FeedCard({ item }: { item: FeedItem }) {
  const { user, book } = item
  return (
    <article className="rounded-card bg-surface p-4 shadow-soft">
      <header className="flex items-center gap-3">
        <Link to={`/u/${user.username}`} viewTransition className="shrink-0" aria-label={user.displayName}>
          <Avatar name={user.displayName} url={user.avatarUrl} size={40} />
        </Link>
        <p className="min-w-0 flex-1 leading-snug">
          <Link to={`/u/${user.username}`} viewTransition className="font-semibold">
            {user.displayName}
          </Link>{' '}
          <span className="text-ink-muted">{t.feed.activity[item.type]}</span>
          <br />
          <time dateTime={item.createdAt} className="text-sm text-ink-muted">
            {timeAgo(item.createdAt)}
          </time>
        </p>
      </header>
      <Link to={`/books/${book.id}`} viewTransition className="mt-3 flex gap-4 rounded-2xl bg-surface-2/60 p-3 active:bg-surface-2">
        <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-16" />
        <div className="min-w-0 self-center">
          <p className="line-clamp-2 font-serif text-lg leading-snug font-semibold">{book.title}</p>
          <p className="truncate text-sm text-ink-muted">{authorsLine(book.authors)}</p>
          {item.rating && <div className="mt-1.5"><Stars value={item.rating} /></div>}
        </div>
      </Link>
      {item.review && <p className="mt-3 line-clamp-4 font-serif leading-relaxed whitespace-pre-line">«{item.review.body}»</p>}
    </article>
  )
}

export function FeedPage() {
  const queryClient = useQueryClient()
  const feed = useInfiniteQuery({
    queryKey: keys.feed,
    queryFn: ({ pageParam }) => endpoints.feed(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })

  // Infinite scroll: load the next page when the sentinel at the bottom comes into view
  const sentinel = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasNextPage) return
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && !isFetchingNextPage && fetchNextPage(), { rootMargin: '400px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const items = feed.data?.pages.flatMap((p) => p.items) ?? []

  return (
    <>
      <PageHeader title={t.feed.title} />
      <PullToRefresh onRefresh={() => Promise.all([feed.refetch(), queryClient.invalidateQueries({ queryKey: keys.reading })])}>
        <InstallPrompt />
        <ReadingNowSection />
        {feed.isPending ? (
          <div className="flex flex-col gap-4 px-4" aria-busy="true">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}
          </div>
        ) : feed.isError ? (
          <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t.feed.emptyTitle}
            text={t.feed.emptyText}
            illustration={<img src="/icon.svg" alt="" className="size-28 rounded-[1.75rem] shadow-soft" />}
            action={<Link to="/search?tab=people" viewTransition className={buttonClass('secondary')}>{t.feed.findPeople}</Link>}
          />
        ) : (
          <div className="flex flex-col gap-4 px-4 pb-6">
            {items.map((item) => <FeedCard key={item.id} item={item} />)}
            <div ref={sentinel} />
            {hasNextPage ? (
              // Visible fallback for keyboard users and when IntersectionObserver doesn't fire
              <Button variant="ghost" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>{t.common.loadMore}</Button>
            ) : (
              <p className="py-4 text-center text-ink-muted">{t.feed.end}</p>
            )}
          </div>
        )}
      </PullToRefresh>
    </>
  )
}
