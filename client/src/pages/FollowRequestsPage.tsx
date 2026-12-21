import type { UserLite } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { endpoints, keys } from '../api/endpoints'
import { useAuth, useMe } from '../auth/AuthContext'
import { BookRowSkeleton } from '../components/BookRow'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { PageHeader } from '../components/PageHeader'
import { UserRow } from '../components/UserRow'
import { t } from '../i18n/uk'

/** People waiting to follow a private profile: approve or decline each. */
export function FollowRequestsPage() {
  const me = useMe()
  const { setUser } = useAuth()
  const queryClient = useQueryClient()
  const requests = useQuery({ queryKey: keys.followRequests, queryFn: endpoints.followRequests })
  const answer = useMutation({
    mutationFn: ({ user, approve }: { user: UserLite; approve: boolean }) => endpoints.answerRequest(user.username, approve),
    onSuccess: (_data, { user }) => {
      queryClient.setQueryData<UserLite[]>(keys.followRequests, (list) => list?.filter((u) => u.id !== user.id))
      // The badge in Settings counts these; followers changed too
      setUser({ ...me, pendingRequests: Math.max(0, me.pendingRequests - 1) })
      void queryClient.invalidateQueries({ queryKey: keys.profile(me.username) })
    },
  })

  return (
    <>
      <PageHeader title={t.settings.requests} back />
      {requests.isPending ? (
        [0, 1, 2].map((i) => <BookRowSkeleton key={i} />)
      ) : requests.isError ? (
        <ErrorState error={requests.error} onRetry={() => requests.refetch()} />
      ) : requests.data.length ? (
        <ul>
          {requests.data.map((user) => (
            <li key={user.id} className="flex items-center pr-5">
              <div className="min-w-0 flex-1"><UserRow user={user} /></div>
              <div className="flex shrink-0 gap-2">
                <Button className="min-h-11 px-4 text-sm" disabled={answer.isPending} onClick={() => answer.mutate({ user, approve: true })}>{t.settings.approve}</Button>
                <Button variant="secondary" className="min-h-11 px-4 text-sm" disabled={answer.isPending} onClick={() => answer.mutate({ user, approve: false })}>{t.settings.decline}</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t.settings.requestsEmpty} />
      )}
    </>
  )
}
