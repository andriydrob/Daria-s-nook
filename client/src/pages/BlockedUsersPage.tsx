import { useQuery } from '@tanstack/react-query'
import { endpoints, keys } from '../api/endpoints'
import { BookRowSkeleton } from '../components/BookRow'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { UnblockButton } from '../components/ModerationButton'
import { PageHeader } from '../components/PageHeader'
import { UserRow } from '../components/UserRow'
import { t } from '../i18n/uk'

export function BlockedUsersPage() {
  const blocked = useQuery({ queryKey: keys.blockedUsers, queryFn: endpoints.blockedUsers })
  return (
    <>
      <PageHeader title={t.moderation.list} back />
      {blocked.isPending ? (
        [0, 1].map((i) => <BookRowSkeleton key={i} />)
      ) : blocked.isError ? (
        <ErrorState error={blocked.error} onRetry={() => blocked.refetch()} />
      ) : blocked.data.length ? (
        <ul>
          {blocked.data.map((user) => (
            <li key={user.id} className="flex items-center pr-5">
              <div className="min-w-0 flex-1"><UserRow user={user} /></div>
              <UnblockButton username={user.username} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t.moderation.listEmpty} />
      )}
    </>
  )
}
