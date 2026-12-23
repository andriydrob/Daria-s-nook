import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { ErrorState } from '../components/ErrorState'
import { MessageInput } from '../components/MessageInput'
import { PageHeader } from '../components/PageHeader'
import { PostCard } from '../components/PostCard'
import { Skeleton } from '../components/Skeleton'
import { t } from '../i18n/uk'

/** A post and its discussion. */
export function PostPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const thread = useQuery({ queryKey: keys.post(id), queryFn: () => endpoints.post(id) })

  return (
    <div className="flex min-h-[calc(100dvh-5rem-env(safe-area-inset-bottom))] flex-col md:min-h-dvh">
      <PageHeader title={t.posts.thread} back />
      {thread.isPending ? (
        <Skeleton className="mx-4 h-40" />
      ) : thread.isError ? (
        <ErrorState error={thread.error} onRetry={() => thread.refetch()} />
      ) : (
        <>
          <div className="flex flex-col gap-3 px-4 pb-4">
            <PostCard post={thread.data.post} inThread onDeleted={() => navigate('/', { replace: true })} />
            <h2 className="mt-2 px-1 font-semibold text-ink-muted">{thread.data.replies.length ? t.posts.replies(thread.data.post.repliesCount) : t.posts.noReplies}</h2>
            {thread.data.replies.map((reply) => <PostCard key={reply.id} post={reply} inThread isReply />)}
          </div>
          <MessageInput
            label={t.posts.replyLabel}
            sendLabel={t.posts.reply}
            maxLength={1000}
            onSend={async (body) => {
              await endpoints.replyToPost(id, body)
              await queryClient.invalidateQueries({ queryKey: keys.posts })
            }}
          />
        </>
      )}
    </div>
  )
}
