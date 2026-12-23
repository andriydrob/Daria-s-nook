import type { Post } from '@shared/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useMe } from '../auth/AuthContext'
import { t } from '../i18n/uk'
import { authorsLine, timeAgo } from '../lib/format'
import { errorMessage } from '../lib/forms'
import { patchPost } from '../lib/posts'
import { Avatar } from './Avatar'
import { BookCover } from './BookCover'
import { ChatIcon, HeartIcon, TrashIcon } from './icons'

const actionClass = 'flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-ink-muted active:bg-surface-2'

type Props = {
  post: Post
  /** On the discussion screen the text and the counter don't link to itself */
  inThread?: boolean
  onDeleted?: () => void
}

/** A post in a feed, or a post/reply in its discussion. */
export function PostCard({ post, inThread, onDeleted }: Props) {
  const me = useMe()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const { user, book } = post

  const setLiked = (liked: boolean) => patchPost(queryClient, post.id, (p) => (p.likedByMe === liked ? {} : { likedByMe: liked, likesCount: p.likesCount + (liked ? 1 : -1) }))
  const like = useMutation({
    mutationFn: (liked: boolean) => endpoints.setPostLike(post.id, liked),
    onMutate: setLiked, // the heart reacts at once and goes back if the request fails
    onError: (_err, liked) => setLiked(!liked),
  })
  const remove = useMutation({
    mutationFn: () => endpoints.deletePost(post.id),
    onSuccess: () => {
      onDeleted?.()
      return queryClient.invalidateQueries({ queryKey: keys.posts })
    },
  })

  const body = <p className="leading-relaxed break-words whitespace-pre-line">{post.body}</p>
  return (
    <article className="rounded-card bg-surface p-4 shadow-soft">
      <header className="mb-2 flex items-center gap-3">
        <Link to={`/u/${user.username}`} viewTransition className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={user.displayName} url={user.avatarUrl} size={40} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{user.displayName}</span>
            <time dateTime={post.createdAt} className="text-sm text-ink-muted">{timeAgo(post.createdAt)}</time>
          </span>
        </Link>
      </header>
      {inThread ? body : <Link to={`/posts/${post.id}`} viewTransition className="block">{body}</Link>}
      {book && (
        <Link to={`/books/${book.id}`} viewTransition className="mt-3 flex gap-3 rounded-2xl bg-surface-2/60 p-3 active:bg-surface-2">
          <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-12" />
          <span className="min-w-0 self-center">
            <span className="line-clamp-2 font-serif leading-snug font-semibold">{book.title}</span>
            <span className="block truncate text-sm text-ink-muted">{authorsLine(book.authors)}</span>
          </span>
        </Link>
      )}
      <footer className="mt-2 -ml-2 flex items-center gap-2">
        <button
          type="button"
          disabled={like.isPending}
          aria-pressed={post.likedByMe}
          aria-label={`${t.reviews.like}: ${t.reviews.likes(post.likesCount)}`}
          onClick={() => like.mutate(!post.likedByMe)}
          className={`${actionClass} aria-pressed:text-accent`}
        >
          <HeartIcon filled={post.likedByMe} /> {post.likesCount}
        </button>
        {!inThread && (
          <Link to={`/posts/${post.id}`} viewTransition aria-label={t.posts.replies(post.repliesCount)} className={actionClass}>
            <ChatIcon /> {post.repliesCount}
          </Link>
        )}
        {user.id === me.id && (
          // Two taps: deleting also removes everyone's replies and can't be undone
          <button
            type="button"
            disabled={remove.isPending}
            aria-label={confirming ? undefined : t.common.delete}
            onClick={() => (confirming ? remove.mutate() : setConfirming(true))}
            onBlur={() => setConfirming(false)}
            className={`${actionClass} ml-auto ${confirming ? 'text-accent' : ''}`}
          >
            {confirming ? t.posts.confirmDelete : <TrashIcon className="size-5" />}
          </button>
        )}
      </footer>
      {remove.isError && <p role="alert" className="text-sm text-accent">{errorMessage(remove.error)}</p>}
    </article>
  )
}
