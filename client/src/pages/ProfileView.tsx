import type { ShelfItem } from '@shared/types'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { Avatar } from '../components/Avatar'
import { BookCover } from '../components/BookCover'
import { ErrorState } from '../components/ErrorState'
import { Shelf } from '../components/Shelf'
import { Skeleton } from '../components/Skeleton'
import { t } from '../i18n/uk'
import { authorsLine, formatDate } from '../lib/format'

function ShelfPreview({ title, items }: { title: string; items: ShelfItem[] }) {
  if (!items.length) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-5 text-lg font-semibold">{title}</h2>
      <Shelf label={title}>
        {items.slice(0, 12).map(({ book }) => (
          <Link key={book.id} to={`/books/${book.id}`} viewTransition className="shrink-0 pt-2">
            <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-20" />
          </Link>
        ))}
      </Shelf>
    </section>
  )
}

/** Shared body of /profile and /u/:username. `action` = follow button or edit link. */
export function ProfileView({ username, action }: { username: string; action?: (isMe: boolean, isFollowing: boolean) => ReactNode }) {
  const profile = useQuery({ queryKey: keys.profile(username), queryFn: () => endpoints.profile(username) })
  const shelf = useQuery({ queryKey: keys.userShelf(username), queryFn: () => endpoints.userShelf(username) })

  if (profile.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4 px-5">
        <Skeleton className="h-40" />
        <Skeleton className="h-20" />
      </div>
    )
  }
  if (profile.isError) return <ErrorState error={profile.error} onRetry={() => profile.refetch()} />

  const { user, stats } = profile.data
  const reading = shelf.data?.filter((i) => i.status === 'reading') ?? []
  const read = shelf.data?.filter((i) => i.status === 'read') ?? []
  const statItems = [
    [t.profile.stats.read, stats.read],
    [t.profile.stats.readThisYear, stats.readThisYear],
    [t.profile.stats.reading, stats.reading],
    [t.profile.stats.wantToRead, stats.wantToRead],
  ] as const

  return (
    <div className="flex flex-col gap-6 pb-8">
      <section className="mx-5 flex flex-col items-center gap-3 rounded-card bg-surface p-6 text-center shadow-soft">
        <Avatar name={user.displayName} url={user.avatarUrl} size={88} />
        <div>
          <h2 className="text-2xl font-semibold">{user.displayName}</h2>
          <p className="text-ink-muted">@{user.username}</p>
        </div>
        {user.bio && <p className="max-w-sm leading-relaxed whitespace-pre-line">{user.bio}</p>}
        <div className="flex gap-2 text-sm">
          <Link to={`/u/${user.username}/followers`} viewTransition className="min-h-11 content-center rounded-full px-3 active:bg-surface-2">
            <strong>{profile.data.followersCount}</strong> <span className="text-ink-muted">{t.profile.followers}</span>
          </Link>
          <Link to={`/u/${user.username}/following`} viewTransition className="min-h-11 content-center rounded-full px-3 active:bg-surface-2">
            <strong>{profile.data.followingCount}</strong> <span className="text-ink-muted">{t.profile.following}</span>
          </Link>
        </div>
        {action?.(profile.data.isMe, profile.data.isFollowing)}
        <p className="text-xs text-ink-muted">{t.profile.since(formatDate(user.createdAt, { month: 'long', year: 'numeric' }))}</p>
      </section>

      <dl className="mx-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statItems.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse rounded-card bg-surface p-4 shadow-soft">
            <dt className="text-sm text-ink-muted">{label}</dt>
            <dd className="font-serif text-3xl font-semibold text-forest">{value}</dd>
          </div>
        ))}
      </dl>

      <ShelfPreview title={t.profile.nowReading} items={reading} />
      <ShelfPreview title={t.profile.recentlyRead} items={read} />
      {shelf.isSuccess && !reading.length && !read.length && <p className="px-5 text-center text-ink-muted">{t.profile.nothingYet}</p>}
    </div>
  )
}
