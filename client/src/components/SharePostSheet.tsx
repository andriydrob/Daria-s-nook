import type { UserLite } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { endpoints, keys } from '../api/endpoints'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { Avatar } from './Avatar'
import { Button } from './Button'
import { ShareIcon } from './icons'
import { Sheet } from './Sheet'

/** Forward a post: into an open chat, or as a link to any other app. */
export function SharePostSheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const chats = useQuery({ queryKey: keys.conversations, queryFn: endpoints.conversations })
  const [copied, setCopied] = useState(false)
  const open = chats.data?.filter((c) => c.status === 'accepted') ?? []

  const shareLink = async () => {
    const url = `${window.location.origin}/posts/${postId}`
    if (navigator.share) return navigator.share({ url }).catch(() => {}) // closing the system sheet is not an error
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }

  return (
    <Sheet open onClose={onClose} title={t.posts.shareTo}>
      <div className="flex flex-col gap-3">
        {chats.isPending && <p aria-live="polite" className="text-ink-muted">{t.common.loading}</p>}
        {chats.isError && <p role="alert" className="text-sm text-accent">{errorMessage(chats.error)}</p>}
        {chats.isSuccess && open.length === 0 && <p className="text-ink-muted">{t.posts.shareNoChats}</p>}
        <ul>{open.map(({ user }) => <Recipient key={user.id} user={user} postId={postId} />)}</ul>
        <Button variant="secondary" onClick={() => void shareLink()}><ShareIcon /> <span aria-live="polite">{copied ? t.posts.linkCopied : t.posts.shareLink}</span></Button>
      </div>
    </Sheet>
  )
}

function Recipient({ user, postId }: { user: UserLite; postId: string }) {
  const queryClient = useQueryClient()
  const [id] = useState(() => crypto.randomUUID()) // the same for a retry, so it can't arrive twice
  const send = useMutation({
    mutationFn: () => endpoints.sendMessage(user.username, { id, postId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.conversations }), // the chats too: their keys start with it
  })
  return (
    <li className="py-1">
      <div className="flex min-h-14 items-center gap-3">
        <Avatar name={user.displayName} url={user.avatarUrl} size={40} />
        <span className="min-w-0 flex-1 truncate font-semibold">{user.displayName}</span>
        <Button variant={send.isSuccess ? 'secondary' : 'primary'} className="min-h-11 px-4 text-sm" aria-label={`${send.isSuccess ? t.posts.shareSent : t.chat.send}: ${user.displayName}`} disabled={send.isPending || send.isSuccess} onClick={() => send.mutate()}>
          {send.isSuccess ? t.posts.shareSent : t.chat.send}
        </Button>
      </div>
      {send.isError && <p role="alert" className="text-sm text-accent">{errorMessage(send.error)}</p>}
    </li>
  )
}
