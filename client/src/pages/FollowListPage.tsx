import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { BookRowSkeleton } from '../components/BookRow'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { PageHeader } from '../components/PageHeader'
import { UserRow } from '../components/UserRow'
import { t } from '../i18n/uk'

export function FollowListPage({ direction }: { direction: 'followers' | 'following' }) {
  const { username = '' } = useParams()
  const list = useQuery({ queryKey: keys.follows(username, direction), queryFn: () => endpoints.follows(username, direction) })

  return (
    <>
      <PageHeader title={direction === 'followers' ? t.profile.followers : t.profile.following} back />
      {list.isPending ? (
        [0, 1, 2].map((i) => <BookRowSkeleton key={i} />)
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.data.length ? (
        <ul>{list.data.map((u) => <li key={u.id}><UserRow user={u} /></li>)}</ul>
      ) : (
        <EmptyState title={direction === 'followers' ? t.profile.noFollowers : t.profile.noFollowing} />
      )}
    </>
  )
}
