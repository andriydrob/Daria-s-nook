import type { FeedItem, Page, Post } from '@shared/types'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { MailIcon } from '../components/icons'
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

function MessagesLink() {
  const chats = useQuery({ queryKey: keys.conversations, queryFn: endpoints.conversations, refetchInterval: 60_000 })
  const unread = chats.data?.filter((c) => c.unread).length ?? 0
  return (
    <Link to="/messages" viewTransition aria-label={unread ? `${t.chat.title}: ${t.chat.unread(unread)}` : t.chat.title} className="relative flex size-11 items-center justify-center rounded-full text-ink active:bg-surface-2">
      <MailIcon />
      {unread > 0 && <span aria-hidden="true" className="absolute top-0.5 right-0 min-w-5 rounded-full bg-accent px-1 text-center text-xs leading-5 font-bold text-on-accent">{unread}</span>}
    </Link>
  )
}

/** Home: friends' posts and book news, or recommended posts from everyone. The tab is in the URL, so "back" returns to it. */
export function FeedPage() {
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const [composing, setComposing] = useState(false)
  const tab: Tab = params.get('tab') === 'forYou' ? 'forYou' : 'friends'

  return (
    <>
      <PageHeader title={t.appName} action={<MessagesLink />}>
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

function FeedList({ tab, composer }: { tab: Tab; composer: ReactNode }) {
  const queryClient = useQueryClient()
  const feed = useInfiniteQuery({
    queryKey: tab === 'friends' ? keys.feed : keys.forYou,
    queryFn: ({ pageParam }): Promise<Page<FeedItem | Post>> => (tab === 'friends' ? endpoints.feed(pageParam) : endpoints.forYou(pageParam)),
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
        <InstallPrompt />
        <div className="flex flex-col">{composer}</div>
        {tab === 'friends' && <ReadingNowSection />}
        {feed.isPending ? (
          <div className="flex flex-col gap-4 px-4" aria-busy="true">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}
          </div>
        ) : feed.isError ? (
          <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t.feed.emptyTitle}
            text={tab === 'friends' ? t.feed.emptyText : t.feed.forYouEmpty}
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
