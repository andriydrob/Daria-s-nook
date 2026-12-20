import type { Profile } from '@shared/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { Button } from '../components/Button'
import { buttonClass } from '../components/buttonStyles'
import { PageHeader } from '../components/PageHeader'
import { t } from '../i18n/uk'
import { ProfileView } from './ProfileView'

function FollowButton({ username, isFollowing }: { username: string; isFollowing: boolean }) {
  const queryClient = useQueryClient()
  const follow = useMutation({
    mutationFn: (next: boolean) => endpoints.setFollow(username, next),
    // Optimistic: the button and the counter switch instantly, and roll back on error
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: keys.profile(username) })
      const previous = queryClient.getQueryData<Profile>(keys.profile(username))
      queryClient.setQueryData<Profile>(keys.profile(username), (p) =>
        p && { ...p, isFollowing: next, followersCount: p.followersCount + (next ? 1 : -1) },
      )
      return { previous }
    },
    onError: (_e, _next, context) => queryClient.setQueryData(keys.profile(username), context?.previous),
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.profile(username) }),
      queryClient.invalidateQueries({ queryKey: keys.feed }),
    ]),
  })
  return (
    <Button variant={isFollowing ? 'secondary' : 'primary'} aria-pressed={isFollowing} onClick={() => follow.mutate(!isFollowing)} className="w-full max-w-xs">
      {isFollowing ? t.profile.unfollow : t.profile.follow}
    </Button>
  )
}

/** Public profile: /u/:username. Visible without signing in. */
export function UserPage() {
  const { username = '' } = useParams()
  const { status } = useAuth()
  return (
    <>
      <PageHeader title={`@${username}`} back />
      <ProfileView
        username={username}
        action={(isMe, isFollowing) =>
          isMe ? (
            <Link to="/profile/edit" className={buttonClass('secondary')}>{t.profile.edit}</Link>
          ) : status === 'signedIn' ? (
            <FollowButton username={username} isFollowing={isFollowing} />
          ) : (
            <Link to="/login" state={{ from: `/u/${username}` }} className={buttonClass()}>{t.profile.follow}</Link>
          )
        }
      />
    </>
  )
}
