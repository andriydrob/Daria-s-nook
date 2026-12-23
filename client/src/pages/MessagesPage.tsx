import type { Conversation } from '@shared/types'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { Avatar } from '../components/Avatar'
import { BookRowSkeleton } from '../components/BookRow'
import { buttonClass } from '../components/buttonStyles'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { MessageStatus } from '../components/MessageStatus'
import { PageHeader } from '../components/PageHeader'
import { t } from '../i18n/uk'
import { timeAgo } from '../lib/format'

function ChatRow({ chat: { user, lastMessage, unread } }: { chat: Conversation }) {
  return (
    <li>
      <Link to={`/messages/${user.username}`} viewTransition className="flex min-h-18 items-center gap-3 px-5 py-2 active:bg-surface-2">
        <Avatar name={user.displayName} url={user.avatarUrl} size={48} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold">{user.displayName}</span>
            <time dateTime={lastMessage.createdAt} className="shrink-0 text-xs text-ink-muted">{timeAgo(lastMessage.createdAt)}</time>
          </span>
          <span className={`block truncate text-sm ${unread ? 'font-semibold' : 'text-ink-muted'}`}>{lastMessage.mine && <MessageStatus status={lastMessage.read ? 'read' : 'sent'} className="mr-1" />}{lastMessage.mine && t.chat.you}{lastMessage.body || t.chat.sharedPost}</span>
        </span>
        {unread && <span role="img" aria-label={t.chat.newChat} className="size-2.5 shrink-0 rounded-full bg-accent" />}
      </Link>
    </li>
  )
}

/** All private chats; requests waiting for an answer come first. */
export function MessagesPage() {
  const chats = useQuery({ queryKey: keys.conversations, queryFn: endpoints.conversations, staleTime: 0, refetchInterval: 15_000 })
  const requests = chats.data?.filter((c) => c.status === 'incoming') ?? []
  const others = chats.data?.filter((c) => c.status !== 'incoming') ?? []

  return (
    <>
      <PageHeader title={t.chat.title} />
      {chats.isPending ? (
        [0, 1, 2].map((i) => <BookRowSkeleton key={i} />)
      ) : chats.isError ? (
        <ErrorState error={chats.error} onRetry={() => chats.refetch()} />
      ) : chats.data.length === 0 ? (
        <EmptyState title={t.chat.emptyTitle} text={t.chat.emptyText} action={<Link to="/search?tab=people" viewTransition className={buttonClass('secondary')}>{t.feed.findPeople}</Link>} />
      ) : (
        ([[t.chat.requests, requests], [t.chat.chats, others]] as const).map(
          ([title, list]) =>
            list.length > 0 && (
              <section key={title} className="mb-4">
                <h2 className="px-5 py-1 text-sm font-semibold text-ink-muted">{title}</h2>
                <ul>{list.map((chat) => <ChatRow key={chat.user.id} chat={chat} />)}</ul>
              </section>
            ),
        )
      )}
    </>
  )
}
