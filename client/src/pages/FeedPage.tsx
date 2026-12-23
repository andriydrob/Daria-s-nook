import type { FeedItem, Page, Post } from '@shared/types'
import { useInfiniteQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useMe } from '../auth/AuthContext'
import { Avatar } from '../components/Avatar'
import { BookCover } from '../components/BookCover'
import { Button } from '../components/Button'
import { buttonClass } from '../components/buttonStyles'
import { ComposeSheet } from '../components/ComposeSheet'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { InstallPrompt } from '../components/InstallPrompt'
import { PageHeader } from '../components/PageHeader'
import { PostCard } from '../components/PostCard'
import { PullToRefresh } from '../components/PullToRefresh'
import { ReadingNowSection } from '../components/ReadingNowSection'
import { SegmentedControl } from '../components/SegmentedControl'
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

type Tab = 'friends' | 'forYou'
const tabs = Object.entries(t.feed.tabs) as [Tab, string][]

/** Home: friends' posts and book news, or recommended posts from everyone. The tab is in the URL, so "back" returns to it. */
export function FeedPage() {
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const [composing, setComposing] = useState(false)
  const tab: Tab = params.get('tab') === 'forYou' ? 'forYou' : 'friends'

  return (
    <>
      <PageHeader title={t.appName}>
        <div className="mt-2">
          <SegmentedControl name="feed" label={t.feed.tabsLabel} value={tab} options={tabs} onChange={(next) => setParams(next === 'forYou' ? { tab: next } : {}, { replace: true })} />
        </div>
      </PageHeader>
      <FeedList
        key={tab}
        tab={tab}
        composer={
          <button type="button" onClick={() => setComposing(true)} aria-haspopup="dialog" className="mx-4 mb-4 flex min-h-14 items-center gap-3 rounded-card bg-surface px-4 py-2 text-left text-ink-muted shadow-soft active:bg-surface-2">
            <Avatar name={me.displayName} url={me.avatarUrl} size={36} />
            {t.posts.compose}
          </button>
        }
      />
      {composing && <ComposeSheet onClose={() => setComposing(false)} />}
    </>
  )
}

/** Bookmarked posts, opened from the profile. */
export function SavedPostsPage() {
  return (
    <>
      <PageHeader title={t.posts.savedTitle} back />
      <FeedList tab="saved" />
    </>
  )
}

const lists = {
  friends: { key: keys.feed, load: endpoints.feed, title: t.feed.emptyTitle, text: t.feed.emptyText },
  forYou: { key: keys.forYou, load: endpoints.forYou, title: t.feed.emptyTitle, text: t.feed.forYouEmpty },
  saved: { key: keys.savedPosts, load: endpoints.savedPosts, title: t.posts.savedEmpty, text: t.posts.savedEmptyText },
}

function FeedList({ tab, composer }: { tab: keyof typeof lists; composer?: ReactNode }) {
  const list = lists[tab]
  const queryClient = useQueryClient()
  const feed = useInfiniteQuery({
    queryKey: list.key as QueryKey,
    queryFn: ({ pageParam }): Promise<Page<FeedItem | Post>> => list.load(pageParam),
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

  // By id: recommendations are re-ranked between pages, so one post can come twice
  const items = [...new Map(feed.data?.pages.flatMap((p) => p.items).map((item) => [item.id, item])).values()]

  return (
      <PullToRefresh onRefresh={() => Promise.all([feed.refetch(), queryClient.invalidateQueries({ queryKey: keys.reading })])}>
        {composer && <><InstallPrompt /><div className="flex flex-col">{composer}</div></>}
        {tab === 'friends' && <ReadingNowSection />}
        {feed.isPending ? (
          <div className="flex flex-col gap-4 px-4" aria-busy="true">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}
          </div>
        ) : feed.isError ? (
          <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title={list.title}
            text={list.text}
            illustration={<img src="/icon.svg" alt="" className="size-28 rounded-[1.75rem] shadow-soft" />}
            action={tab === 'friends' && <Link to="/search?tab=people" viewTransition className={buttonClass('secondary')}>{t.feed.findPeople}</Link>}
          />
        ) : (
          <div className="flex flex-col gap-4 px-4 pb-6">
            {items.map((item) => (item.type === 'post' ? <PostCard key={item.id} post={item} /> : <FeedCard key={item.id} item={item} />))}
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
  )
}
