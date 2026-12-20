import type { UserLite } from '@shared/types'
import { Link } from 'react-router'
import { Avatar } from './Avatar'

export function UserRow({ user }: { user: UserLite }) {
  return (
    <Link to={`/u/${user.username}`} viewTransition className="flex min-h-16 items-center gap-3 px-5 py-2 active:bg-surface-2">
      <Avatar name={user.displayName} url={user.avatarUrl} size={48} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{user.displayName}</p>
        <p className="truncate text-sm text-ink-muted">@{user.username}</p>
      </div>
    </Link>
  )
}
