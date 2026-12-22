import type { BookDetails, Review } from '@shared/types'
import { reviewSchema } from '@shared/schemas'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { Avatar } from '../components/Avatar'
import { BookCover } from '../components/BookCover'
import { Button } from '../components/Button'
import { buttonClass } from '../components/buttonStyles'
import { ErrorState } from '../components/ErrorState'
import { CheckIcon, ExternalIcon, HeartIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { ShelfButton } from '../components/ShelfButton'
import { ShelfEditor } from '../components/ShelfEditor'
import { Skeleton } from '../components/Skeleton'
import { Stars } from '../components/StarRating'
import { FormError, TextArea } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorsFrom, validate } from '../lib/forms'
import { authorsLine, timeAgo } from '../lib/format'

export function BookPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { status } = useAuth()
  const [editorOpen, setEditorOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const book = useQuery({
    queryKey: keys.book(id),
    queryFn: () => endpoints.book(id),
    // The page is public, but the answer includes the reader's own shelf: wait until a saved sign-in is restored
    enabled: status !== 'loading',
  })

  // An Open Library hit ("ol-OL123W") gets saved on first view: switch the URL to its permanent id
  const realId = book.data?.id
  useEffect(() => {
    if (realId && realId !== id) navigate(`/books/${realId}`, { replace: true })
  }, [realId, id, navigate])

  // Gutenberg summaries come from a slow external API: fetched after the page is already on screen
  const needsDescription = book.data?.source === 'gutenberg' && !book.data.description && book.data.id === id
  const lazyDescription = useQuery({
    queryKey: [...keys.book(id), 'description'],
    queryFn: () => endpoints.description(id),
    enabled: needsDescription,
    staleTime: Infinity,
  })

  if (book.isPending) return <BookSkeleton />
  if (book.isError) return (<><PageHeader title="" back /><ErrorState error={book.error} onRetry={() => book.refetch()} /></>)

  const b = { ...book.data, description: book.data.description ?? lazyDescription.data?.description ?? null }
  const signedIn = status === 'signedIn'
  const longDescription = (b.description?.length ?? 0) > 400

  return (
    <>
      <PageHeader title={b.title} back action={b.createdByMe && <Link to={`/books/${b.id}/edit`} className="min-h-11 content-center px-2 font-semibold text-accent">{t.common.edit}</Link>} />
      <article className="flex flex-col gap-6 px-5 pb-8">
        <div className="flex flex-col items-center gap-4 text-center">
          {/* Soft lamp-light glow behind the cover */}
          <div className="relative">
            <div aria-hidden="true" className="absolute -inset-8 rounded-full bg-accent-soft/70 blur-2xl" />
            <BookCover title={b.title} author={authorsLine(b.authors)} url={b.coverUrl} className="relative w-40" style={{ viewTransitionName: 'book-cover' }} />
          </div>
          <div>
            <h2 className="text-2xl leading-tight font-semibold">{b.title}</h2>
            <p className="mt-1 text-lg text-ink-muted">{authorsLine(b.authors)}{b.firstPublishYear ? ` · ${b.firstPublishYear}` : ''}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            {b.averageRating ? (
              <span className="flex items-center gap-1.5"><Stars value={b.averageRating} /> <strong className="text-ink">{b.averageRating}</strong> · {t.book.ratings(b.ratingsCount)}</span>
            ) : (
              <span>{t.book.noRatings}</span>
            )}
            {b.readersCount > 0 && <span>· {t.book.readers(b.readersCount)}</span>}
          </div>

          {b.myShelf?.status === 'reading' && <ReadingProgress book={b} />}
          {signedIn && !b.myShelf ? (
            // Not on a shelf yet: one tap makes it "want to read", the arrow picks another status
            <div className="w-full max-w-xs"><ShelfButton bookId={b.id} title={b.title} /></div>
          ) : signedIn && b.myShelf ? (
            <Button variant="secondary" onClick={() => setEditorOpen(true)} className="w-full max-w-xs">
              <CheckIcon /> {t.shelf.status[b.myShelf.status]}
            </Button>
          ) : (
            <Link to="/login" state={{ from: `/books/${b.id}` }} className={`${buttonClass()} w-full max-w-xs`}>{t.book.addToShelf}</Link>
          )}
          {b.myShelf?.rating && <p className="text-sm text-ink-muted">{t.shelf.rating}: <Stars value={b.myShelf.rating} /></p>}
        </div>

        <section aria-labelledby="about" className="rounded-card bg-surface p-5 shadow-soft">
          <h3 id="about" className="mb-2 text-lg font-semibold">{t.book.about}</h3>
          {b.description ? (
            <>
              <p className={`leading-relaxed whitespace-pre-line ${longDescription && !expanded ? 'line-clamp-6' : ''}`}>{b.description}</p>
              {longDescription && (
                <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="mt-1 min-h-11 font-semibold text-accent">
                  {expanded ? t.book.readLess : t.book.readMore}
                </button>
              )}
            </>
          ) : lazyDescription.isFetching ? (
            <div aria-busy="true" className="flex flex-col gap-2"><Skeleton className="h-4" /><Skeleton className="h-4 w-4/5" /></div>
          ) : (
            <p className="text-ink-muted">{t.book.noDescription}</p>
          )}
          {(b.pageCount || b.publisher || b.isbn13) && (
            <dl aria-label={t.book.details} className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {b.pageCount && <><dt className="text-ink-muted">{t.book.pages}</dt><dd>{b.pageCount}</dd></>}
              {b.publisher && <><dt className="text-ink-muted">{t.book.publisher}</dt><dd>{b.publisher}</dd></>}
              {b.isbn13 && <><dt className="text-ink-muted">{t.book.isbn}</dt><dd className="tabular-nums">{b.isbn13}</dd></>}
            </dl>
          )}
          {b.subjects.length > 0 && (
            <ul aria-label={t.book.subjects} className="mt-4 flex flex-wrap gap-2">
              {b.subjects.map((s) => <li key={s} className="rounded-full bg-forest-soft px-3 py-1 text-sm text-forest">{s}</li>)}
            </ul>
          )}
          {b.sourceUrl && (
            <a href={b.sourceUrl} target="_blank" rel="noreferrer" className="mt-4 flex min-h-11 items-center gap-2 font-semibold text-forest">
              <ExternalIcon /> {b.source === 'gutenberg' ? t.book.readFree : b.source === 'google' ? t.book.sourceLink.google : t.book.sourceLink.openlibrary}
            </a>
          )}
        </section>

        <Reviews book={b} />
      </article>
      {signedIn && editorOpen && <ShelfEditor book={b} open={editorOpen} onClose={() => setEditorOpen(false)} />}
    </>
  )
}

/** Progress and the way into the reading timer, for books on the "Reading" shelf. */
function ReadingProgress({ book }: { book: BookDetails }) {
  const queryClient = useQueryClient()
  // Load the reading screen's data now, so "Читати" opens it at once instead of showing a skeleton first
  useEffect(() => {
    queryClient.prefetchQuery({ queryKey: keys.bookReading(book.id), queryFn: () => endpoints.bookReading(book.id) })
  }, [queryClient, book.id])
  const total = book.myShelf?.totalPages ?? book.pageCount
  const page = book.myShelf?.currentPage ?? 0
  const percent = total ? Math.min(100, Math.round((page / total) * 100)) : null
  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      {percent !== null && (
        <div className="flex items-center gap-3 text-sm">
          <div role="progressbar" aria-valuemin={0} aria-valuemax={total!} aria-valuenow={page} aria-valuetext={t.reading.pageOf(page, total!)} className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
          <span className="tabular-nums">{percent}%</span>
        </div>
      )}
      <Link to={`/books/${book.id}/read`} viewTransition className={buttonClass()}>{t.reading.read}</Link>
    </div>
  )
}

function Reviews({ book }: { book: BookDetails }) {
  const { user } = useAuth()
  const reviews = useQuery({ queryKey: keys.reviews(book.id), queryFn: () => endpoints.reviews(book.id) })
  const mine = reviews.data?.find((r) => r.user.id === user?.id)
  const others = reviews.data?.filter((r) => r !== mine) ?? []

  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-3">
      <h3 id="reviews" className="text-xl font-semibold">{t.reviews.title}</h3>
      {user && <MyReview book={book} review={mine} />}
      {reviews.isPending ? (
        <Skeleton className="h-28" />
      ) : others.length === 0 && !mine ? (
        <p className="text-ink-muted">{t.reviews.empty}</p>
      ) : (
        others.map((r) => <ReviewCard key={r.id} review={r} bookId={book.id} canLike={!!user} />)
      )}
    </section>
  )
}

function ReviewCard({ review, bookId, canLike, actions }: { review: Review; bookId: string; canLike: boolean; actions?: React.ReactNode }) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  // Your own review (actions present) is never hidden; guests get the safe default (hidden)
  const [revealed, setRevealed] = useState(!review.spoiler || !!actions || user?.settings.hideSpoilers === false)
  const like = useMutation({
    mutationFn: (liked: boolean) => endpoints.setLike(review.id, liked),
    // Optimistic update: the heart reacts instantly, rolls back if the request fails
    onMutate: async (liked) => {
      await queryClient.cancelQueries({ queryKey: keys.reviews(bookId) })
      const previous = queryClient.getQueryData<Review[]>(keys.reviews(bookId))
      queryClient.setQueryData<Review[]>(keys.reviews(bookId), (list) =>
        list?.map((r) => (r.id === review.id ? { ...r, likedByMe: liked, likesCount: r.likesCount + (liked ? 1 : -1) } : r)),
      )
      return { previous }
    },
    onError: (_err, _liked, context) => queryClient.setQueryData(keys.reviews(bookId), context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.reviews(bookId) }),
  })

  return (
    <article className="rounded-card bg-surface p-4 shadow-soft">
      <header className="mb-2 flex items-center gap-3">
        <Link to={`/u/${review.user.username}`} viewTransition className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={review.user.displayName} url={review.user.avatarUrl} size={36} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{review.user.displayName}</span>
            <time dateTime={review.createdAt} className="text-sm text-ink-muted">{timeAgo(review.createdAt)}</time>
          </span>
        </Link>
        {review.rating && <Stars value={review.rating} size={14} />}
      </header>
      {review.spoiler && <span className="mb-2 inline-block rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">{t.reviews.spoilerBadge}</span>}
      {revealed ? (
        <p className="font-serif leading-relaxed whitespace-pre-line">{review.body}</p>
      ) : (
        <button type="button" onClick={() => setRevealed(true)} className="relative block w-full text-left">
          {/* Blurred text shows there's something here without giving it away; the button reads the label, not the text */}
          <span aria-hidden="true" className="line-clamp-3 font-serif leading-relaxed blur-sm select-none">{review.body}</span>
          <span className="absolute inset-0 flex items-center justify-center font-semibold text-accent">{t.reviews.showSpoiler}</span>
        </button>
      )}
      <footer className="mt-2 flex items-center justify-between">
        <button
          type="button"
          disabled={!canLike}
          aria-pressed={review.likedByMe}
          aria-label={`${t.reviews.like}: ${t.reviews.likes(review.likesCount)}`}
          onClick={() => like.mutate(!review.likedByMe)}
          className="-ml-2 flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-ink-muted aria-pressed:text-accent disabled:opacity-100"
        >
          <HeartIcon filled={review.likedByMe} className="transition-transform active:scale-125" /> {review.likesCount}
        </button>
        {actions}
      </footer>
    </article>
  )
}

export function MyReview({ book, review }: { book: BookDetails; review: Review | undefined }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(review?.body ?? '')
  const [spoiler, setSpoiler] = useState(review?.spoiler ?? false)
  const [error, setError] = useState('')
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.reviews(book.id) })

  const save = useMutation({
    mutationFn: (text: string) => endpoints.saveReview(book.id, text, spoiler),
    onSuccess: async () => {
      await refresh()
      setEditing(false)
    },
    onError: (err) => setError(errorsFrom(err).fields.body ?? errorsFrom(err).message),
  })
  const remove = useMutation({ mutationFn: () => endpoints.deleteReview(book.id), onSuccess: refresh })

  if (review && !editing) {
    return (
      <ReviewCard
        review={review}
        bookId={book.id}
        canLike={false}
        actions={
          <div className="flex gap-1">
            <Button variant="ghost" className="min-h-11 px-3 text-sm" onClick={() => { setBody(review.body); setSpoiler(review.spoiler); setEditing(true) }}>{t.common.edit}</Button>
            <Button variant="ghost" className="min-h-11 px-3 text-sm" disabled={remove.isPending} onClick={() => remove.mutate()}>{t.common.delete}</Button>
          </div>
        }
      />
    )
  }

  if (!editing) {
    return <Button variant="secondary" onClick={() => setEditing(true)}>{t.reviews.write}</Button>
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const result = validate(reviewSchema, { body, spoiler })
    setError(result.errors?.body ?? '')
    if (result.data) save.mutate(result.data.body)
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-soft">
      <TextArea label={t.reviews.yours} placeholder={t.reviews.placeholder} value={body} maxLength={5000} rows={5} onChange={(e) => setBody(e.target.value)} error={error} autoFocus />
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} className="mt-1 size-5 accent-accent" />
        <span><span className="font-semibold">{t.reviews.spoiler}</span><br /><span className="text-sm text-ink-muted">{t.reviews.spoilerHint}</span></span>
      </label>
      <FormError message={save.isError && !error ? t.common.errorTitle : undefined} />
      <div className="flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={() => setEditing(false)}>{t.common.cancel}</Button>
        <Button type="submit" className="flex-1" disabled={save.isPending}>{save.isPending ? t.common.saving : t.reviews.publish}</Button>
      </div>
    </form>
  )
}

function BookSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col items-center gap-4 px-5 pt-[calc(env(safe-area-inset-top)+4.5rem)]">
      <Skeleton className="aspect-[2/3] w-40" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-12 w-full max-w-xs rounded-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}
