import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { ErrorState } from '../components/ErrorState'
import { MessageInput } from '../components/MessageInput'
import { PageHeader } from '../components/PageHeader'
import { Skeleton } from '../components/Skeleton'
import { t } from '../i18n/uk'
import { formatDate } from '../lib/format'
import { errorMessage } from '../lib/forms'

/** A private chat with one reader. The first message is a request the other side accepts or declines. */
export function ChatPage() {
  const { username = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // shortcut: polls while the chat is on screen, switch to Supabase Realtime if this gets too slow or costly
  const thread = useQuery({ queryKey: keys.messages(username), queryFn: () => endpoints.messages(username), staleTime: 0, refetchInterval: 5_000 })
  const answer = useMutation({
    mutationFn: (accept: boolean) => endpoints.answerChatRequest(username, accept),
    onSuccess: async (_data, accept) => {
      await queryClient.invalidateQueries({ queryKey: keys.conversations }) // this chat's key starts with it too
      if (!accept) navigate('/messages', { replace: true })
    },
  })

  // Newest message in view on open and when one arrives. Opening also marked it read: refresh the badge
  const lastId = thread.data?.messages.at(-1)?.id
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!lastId) return
    end.current?.scrollIntoView({ block: 'end' })
    void queryClient.invalidateQueries({ queryKey: keys.conversations, exact: true })
  }, [lastId, queryClient])

  const data = thread.data
  return (
    <div className="flex min-h-[calc(100dvh-5rem-env(safe-area-inset-bottom))] flex-col md:min-h-dvh">
      <PageHeader
        title={data?.user.displayName ?? `@${username}`}
        back
        action={data && <Link to={`/u/${username}`} viewTransition aria-label={t.nav.profile}><Avatar name={data.user.displayName} url={data.user.avatarUrl} size={40} /></Link>}
      />
      {thread.isPending ? (
        <Skeleton className="mx-4 h-24" />
      ) : !data ? (
        <ErrorState error={thread.error} onRetry={() => thread.refetch()} />
      ) : (
        <>
          <ol aria-live="polite" className="flex flex-col gap-2 px-4 pb-2">
            {data.messages.map((m) => (
              <li key={m.id} className={`max-w-[80%] rounded-3xl px-4 py-2 ${m.mine ? 'self-end bg-accent text-on-accent' : 'self-start bg-surface shadow-soft'}`}>
                <p className="break-words whitespace-pre-line">{m.body}</p>
                <time dateTime={m.createdAt} className="block text-right text-xs opacity-80">{formatDate(m.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
              </li>
            ))}
          </ol>
          {data.status === 'incoming' && (
            <section className="mx-4 my-2 flex flex-col gap-3 rounded-card bg-surface p-4 text-center shadow-soft">
              <p className="font-semibold">{t.chat.incoming(data.user.displayName)}</p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" disabled={answer.isPending} onClick={() => answer.mutate(false)}>{t.chat.decline}</Button>
                <Button className="flex-1" disabled={answer.isPending} onClick={() => answer.mutate(true)}>{t.chat.accept}</Button>
              </div>
              {answer.isError && <p role="alert" className="text-sm text-accent">{errorMessage(answer.error)}</p>}
            </section>
          )}
          {data.status === 'outgoing' && <p className="px-8 py-4 text-center text-sm text-ink-muted">{t.chat.waiting}</p>}
          {data.status === 'none' && <p className="px-8 py-4 text-center text-sm text-ink-muted">{t.chat.firstHint}</p>}
          {(data.status === 'accepted' || data.status === 'none') && (
            <MessageInput
              label={t.chat.message}
              sendLabel={t.chat.send}
              maxLength={2000}
              onSend={async (body) => queryClient.setQueryData(keys.messages(username), await endpoints.sendMessage(username, body))}
            />
          )}
          <div ref={end} className="scroll-mb-40" />
        </>
      )}
    </div>
  )
}
