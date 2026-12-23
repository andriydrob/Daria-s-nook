import type { MessageThread, Post } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { ErrorState } from '../components/ErrorState'
import { MessageInput } from '../components/MessageInput'
import { MessageStatus } from '../components/MessageStatus'
import { ModerationButton } from '../components/ModerationButton'
import { PageHeader } from '../components/PageHeader'
import { Skeleton } from '../components/Skeleton'
import { t } from '../i18n/uk'
import { formatDate } from '../lib/format'
import { errorMessage } from '../lib/forms'

const messageTime = (iso: string) => formatDate(iso, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** A forwarded post inside a bubble; opens its discussion. */
function SharedPost({ post }: { post: Post }) {
  return (
    <Link to={`/posts/${post.id}`} viewTransition className="my-1 block w-56 max-w-full overflow-hidden rounded-2xl bg-surface text-ink">
      {post.imageUrl && <img src={post.imageUrl} alt={t.posts.photoAlt(post.user.displayName)} className="aspect-square w-full object-cover" />}
      <span className="block p-3">
        <span className="block truncate text-sm font-semibold">{post.user.displayName}</span>
        {post.body && <span className="line-clamp-3 text-sm break-words">{post.body}</span>}
        {post.book && <span className="mt-1 block truncate text-sm text-ink-muted">«{post.book.title}»</span>}
      </span>
    </Link>
  )
}

type Unsent = { id: string; body: string; createdAt: string; failed: boolean }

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

  // Messages on their way or failed. In the query cache, not in state, so they're still here after leaving the chat.
  // shortcut: lost when the app is closed, keep them in localStorage if that turns out to matter
  const outbox = useQuery<Unsent[]>({ queryKey: keys.outbox(username), queryFn: () => [], enabled: false, initialData: [], gcTime: Infinity })
  const setOutbox = (update: (list: Unsent[]) => Unsent[]) => queryClient.setQueryData<Unsent[]>(keys.outbox(username), (list) => update(list ?? []))
  const queue = useRef(Promise.resolve()) // one at a time, so quick messages arrive in order

  const deliver = async ({ id, body }: Unsent) => {
    try {
      const updated = await endpoints.sendMessage(username, { id, body })
      await queryClient.cancelQueries({ queryKey: keys.messages(username) }) // an older poll must not overwrite this
      queryClient.setQueryData<MessageThread>(keys.messages(username), updated)
      setOutbox((list) => list.filter((m) => m.id !== id))
      void queryClient.invalidateQueries({ queryKey: keys.conversations, exact: true })
    } catch {
      setOutbox((list) => list.map((m) => (m.id === id ? { ...m, failed: true } : m)))
    }
  }
  const send = (message: Unsent) => {
    setOutbox((list) => [...list.filter((m) => m.id !== message.id), message])
    queue.current = queue.current.then(() => deliver(message))
  }

  const delivered = thread.data?.messages ?? []
  const unsent = outbox.data.filter((m) => !delivered.some((d) => d.id === m.id)) // a poll may bring it before the answer does

  // Newest message in view on open and when one arrives. Opening also marked it read: refresh the badge
  const lastId = (unsent.at(-1) ?? delivered.at(-1))?.id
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
        action={data && <><ModerationButton user={data.user} /><Link to={`/u/${username}`} viewTransition aria-label={t.nav.profile}><Avatar name={data.user.displayName} url={data.user.avatarUrl} size={40} /></Link></>}
      />
      {thread.isPending ? (
        <Skeleton className="mx-4 h-24" />
      ) : !data ? (
        <ErrorState error={thread.error} onRetry={() => thread.refetch()} />
      ) : (
        <>
          <ol aria-live="polite" className="flex flex-col gap-2 px-4 pb-2">
            {delivered.map((m) => (
              <li key={m.id} className={`max-w-[80%] rounded-3xl px-4 py-2 ${m.mine ? 'self-end bg-accent text-on-accent' : 'self-start bg-surface shadow-soft'}`}>
                {m.body && <p className="break-words whitespace-pre-line">{m.body}</p>}
                {m.post ? <SharedPost post={m.post} /> : !m.body && <p className="italic opacity-80">{t.chat.postUnavailable}</p>}
                <span className="flex items-center justify-end gap-1 text-xs">
                  <time dateTime={m.createdAt} className="opacity-80">{messageTime(m.createdAt)}</time>
                  {m.mine && <MessageStatus status={m.read ? 'read' : 'sent'} />}
                </span>
              </li>
            ))}
            {unsent.map((m) => (
              // A failed one is on a light bubble: a red tick can't be seen on the accent colour
              <li key={m.id} className={`max-w-[80%] self-end rounded-3xl px-4 py-2 ${m.failed ? 'border border-line bg-surface' : 'bg-accent text-on-accent'}`}>
                <p className="break-words whitespace-pre-line">{m.body}</p>
                <span className="flex items-center justify-end gap-1 text-xs">
                  {m.failed ? (
                    <button type="button" onClick={() => send({ ...m, failed: false })} className="-my-2 min-h-11 font-semibold text-accent">{t.chat.status.failed}. {t.chat.retry}</button>
                  ) : (
                    <time dateTime={m.createdAt} className="opacity-80">{messageTime(m.createdAt)}</time>
                  )}
                  <MessageStatus status={m.failed ? 'failed' : 'sending'} />
                </span>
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
          {data.status === 'blocked' && <p className="px-8 py-4 text-center text-sm text-ink-muted">{t.chat.blocked}</p>}
          {data.status === 'none' && <p className="px-8 py-4 text-center text-sm text-ink-muted">{t.chat.firstHint}</p>}
          {(data.status === 'accepted' || (data.status === 'none' && unsent.length === 0)) && (
            <MessageInput
              label={t.chat.message}
              sendLabel={t.chat.send}
              maxLength={2000}
              onSend={(body) => send({ id: crypto.randomUUID(), body, createdAt: new Date().toISOString(), failed: false })}
            />
          )}
          <div ref={end} className="scroll-mb-40" />
        </>
      )}
    </div>
  )
}
