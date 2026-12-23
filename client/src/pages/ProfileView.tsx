import type { Profile, ShelfItem } from '@shared/types'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { Avatar } from '../components/Avatar'
import { BookmarkIcon, ChartIcon, LockIcon } from '../components/icons'
import { BookCover } from '../components/BookCover'
import { ErrorState } from '../components/ErrorState'
import { IconBadge, SettingsLink } from '../components/Settings'
import { Shelf } from '../components/Shelf'
import { Skeleton } from '../components/Skeleton'
import { t } from '../i18n/uk'
import { authorsLine, formatDate } from '../lib/format'

/** The yearly goal from Settings, as a progress bar on your own profile. */
function GoalProgress({ done, goal }: { done: number; goal: number }) {
  return (
    <Link to="/settings" viewTransition className="mx-5 flex flex-col gap-2 rounded-card bg-surface p-4 shadow-soft">
      <span className="flex justify-between gap-2 text-sm">
        <span className="font-semibold">{t.settings.yearlyGoal}</span>
        <span className="text-ink-muted">{done >= goal ? t.settings.goalDone : t.settings.goalProgress(done, goal)}</span>
      </span>
      <span role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(done, goal)} aria-valuetext={t.settings.goalProgress(done, goal)} className="block h-2.5 overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full bg-forest" style={{ width: `${Math.min(100, (done / goal) * 100)}%` }} />
      </span>
    </Link>
  )
}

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
export function ProfileView({ username, action }: { username: string; action?: (profile: Profile) => ReactNode }) {
  const { status, user: me } = useAuth()
  // Wait for the session: what a private profile shows depends on who is looking
  const profile = useQuery({ queryKey: keys.profile(username), queryFn: () => endpoints.profile(username), enabled: status !== 'loading' })
  const shelf = useQuery({ queryKey: keys.userShelf(username), queryFn: () => endpoints.userShelf(username), enabled: !!profile.data?.canSeeShelves })

  if (profile.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4 px-5">
        <Skeleton className="h-40" />
        <Skeleton className="h-20" />
      </div>
    )
  }
  if (profile.isError) return <ErrorState error={profile.error} onRetry={() => profile.refetch()} />

  const { user, stats, canSeeShelves, isBlocked } = profile.data
  const goal = profile.data.isMe ? me?.settings.yearlyGoal : null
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
          {(['followers', 'following'] as const).map((direction) => {
            const content = (
              <>
                <strong>{direction === 'followers' ? profile.data.followersCount : profile.data.followingCount}</strong>{' '}
                <span className="text-ink-muted">{t.profile[direction]}</span>
              </>
            )
            // A private profile hides who follows whom: the counts stay, the lists don't open
            return canSeeShelves ? (
              <Link key={direction} to={`/u/${user.username}/${direction}`} viewTransition className="min-h-11 content-center rounded-full px-3 active:bg-surface-2">{content}</Link>
            ) : (
              <span key={direction} className="min-h-11 content-center px-3">{content}</span>
            )
          })}
        </div>
        {action?.(profile.data)}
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

      {goal ? <GoalProgress done={stats.readThisYear} goal={goal} /> : null}

      {profile.data.isMe && (
        <ul className="mx-5 divide-y divide-line overflow-hidden rounded-card bg-surface shadow-soft">
          <SettingsLink to="/stats" icon={<IconBadge color="#3d6b4f"><ChartIcon /></IconBadge>} label={t.stats.title} />
          <SettingsLink to="/saved" icon={<IconBadge color="#b0502d"><BookmarkIcon /></IconBadge>} label={t.posts.savedTitle} />
        </ul>
      )}

      {!canSeeShelves && (
        <section className="mx-5 flex flex-col items-center gap-2 rounded-card bg-surface p-6 text-center shadow-soft">
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-forest-soft text-forest"><LockIcon className="size-6" /></span>
          <h2 className="text-lg font-semibold">{isBlocked ? t.moderation.blockedTitle : t.profile.privateTitle}</h2>
          <p className="max-w-xs text-ink-muted">{isBlocked ? t.moderation.blockedText : t.profile.privateText}</p>
        </section>
      )}

      <ShelfPreview title={t.profile.nowReading} items={reading} />
      <ShelfPreview title={t.profile.recentlyRead} items={read} />
      {shelf.isSuccess && !reading.length && !read.length && <p className="px-5 text-center text-ink-muted">{t.profile.nothingYet}</p>}
    </div>
  )
}
