import type { Profile } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { Button } from '../components/Button'
import { buttonClass } from '../components/buttonStyles'
import { MailIcon } from '../components/icons'
import { ModerationButton, UnblockButton } from '../components/ModerationButton'
import { PageHeader } from '../components/PageHeader'
import { t } from '../i18n/uk'
import { ProfileView } from './ProfileView'

function FollowButton({ username, isFollowing, requested }: { username: string; isFollowing: boolean; requested: boolean }) {
  const queryClient = useQueryClient()
  const follow = useMutation({
    mutationFn: (next: boolean) => endpoints.setFollow(username, next),
    // Optimistic: the button and the counter switch instantly, and roll back on error
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: keys.profile(username) })
      const previous = queryClient.getQueryData<Profile>(keys.profile(username))
      queryClient.setQueryData<Profile>(keys.profile(username), (p) =>
        p &&
        (p.isPrivate && next
          ? { ...p, requested: true } // a private profile has to approve first
          : { ...p, isFollowing: next, requested: false, followersCount: p.followersCount - (p.isFollowing ? 1 : 0) + (next ? 1 : 0) }),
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
    // Tapping "Requested" withdraws the request, like Instagram
    <Button variant={isFollowing || requested ? 'secondary' : 'primary'} aria-pressed={isFollowing || requested} onClick={() => follow.mutate(!(isFollowing || requested))} className="w-full max-w-xs">
      {isFollowing ? t.profile.unfollow : requested ? t.profile.requested : t.profile.follow}
    </Button>
  )
}

/** Public profile: /u/:username. Visible without signing in. */
export function UserPage() {
  const { username = '' } = useParams()
  const { status } = useAuth()
  const profile = useQuery({ queryKey: keys.profile(username), queryFn: () => endpoints.profile(username), enabled: false }).data // loaded by ProfileView
  return (
    <>
      <PageHeader title={`@${username}`} back action={status === 'signedIn' && profile && !profile.isMe && !profile.isBlocked && <ModerationButton user={profile.user} />} />
      <ProfileView
        username={username}
        action={({ isMe, isFollowing, requested, isBlocked }) =>
          isMe ? (
            <Link to="/profile/edit" className={buttonClass('secondary')}>{t.profile.edit}</Link>
          ) : isBlocked ? (
            <UnblockButton username={username} />
          ) : status === 'signedIn' ? (
            <div className="flex w-full max-w-xs flex-col gap-2">
              <FollowButton username={username} isFollowing={isFollowing} requested={requested} />
              <Link to={`/messages/${username}`} viewTransition className={buttonClass('secondary')}><MailIcon /> {t.chat.write}</Link>
            </div>
          ) : (
            <Link to="/login" state={{ from: `/u/${username}` }} className={buttonClass()}>{t.profile.follow}</Link>
          )
        }
      />
    </>
  )
}
