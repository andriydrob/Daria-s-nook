import { postSchema } from '@shared/schemas'
import type { BookSummary } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { endpoints, keys } from '../api/endpoints'
import { t } from '../i18n/uk'
import { authorsLine } from '../lib/format'
import { errorsFrom, validate } from '../lib/forms'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { BookCover } from './BookCover'
import { Button } from './Button'
import { CloseIcon, PlusIcon } from './icons'
import { Sheet } from './Sheet'
import { FormError, TextArea } from './TextField'

/** New post: text and, if it's about a book, the book. */
export function ComposeSheet({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [body, setBody] = useState('')
  const [book, setBook] = useState<BookSummary | null>(null)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')

  const publish = useMutation({
    mutationFn: (text: string) => endpoints.createPost(text, book?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.posts })
      onClose()
    },
  })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const result = validate(postSchema, { body, bookId: book?.id })
    setError(result.errors?.body ?? '')
    if (result.data) publish.mutate(result.data.body)
  }
  const failure = publish.isError ? errorsFrom(publish.error) : null

  return (
    <Sheet open onClose={onClose} title={t.posts.newPost}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextArea label={t.posts.body} placeholder={t.posts.placeholder} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={5} error={error || failure?.fields.body} data-autofocus />
        {book ? (
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
            <BookLine book={book} />
            <button type="button" onClick={() => setBook(null)} aria-label={t.posts.removeBook} className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted"><CloseIcon /></button>
          </div>
        ) : picking ? (
          <BookPicker onPick={(picked) => { setBook(picked); setPicking(false) }} />
        ) : (
          <button type="button" onClick={() => setPicking(true)} className="flex min-h-11 items-center gap-2 self-start font-semibold text-forest"><PlusIcon /> {t.posts.attachBook}</button>
        )}
        <FormError message={failure?.message} />
        <Button type="submit" disabled={publish.isPending}>{publish.isPending ? t.posts.publishing : t.posts.publish}</Button>
      </form>
    </Sheet>
  )
}

function BookLine({ book }: { book: BookSummary }) {
  return (
    <>
      <BookCover title={book.title} author={authorsLine(book.authors)} url={book.coverUrl} className="w-10" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-serif leading-snug font-semibold">{book.title}</span>
        <span className="block truncate text-sm text-ink-muted">{authorsLine(book.authors)}</span>
      </span>
    </>
  )
}

function BookPicker({ onPick }: { onPick: (book: BookSummary) => void }) {
  const [q, setQ] = useState('')
  const term = useDebouncedValue(q.trim(), 300)
  const results = useQuery({ queryKey: ['search', term], queryFn: ({ signal }) => endpoints.searchBooks(term, signal), enabled: term.length >= 2 })
  return (
    <div className="flex flex-col gap-2">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} // searching must not publish the post
        placeholder={t.search.placeholderBooks}
        aria-label={t.search.placeholderBooks}
        autoFocus
        className="min-h-12 w-full rounded-full bg-surface-2 px-5 outline-none placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-accent"
      />
      {results.isFetching && !results.data && <p aria-live="polite" className="text-center text-ink-muted">{t.common.loading}</p>}
      {results.isError && <p role="alert" className="text-center text-sm text-accent">{t.common.errorTitle}</p>}
      {results.data?.length === 0 && <p className="text-center text-ink-muted">{t.search.nothing}</p>}
      <ul>
        {results.data?.slice(0, 8).map((book) => (
          <li key={book.id}>
            <button type="button" onClick={() => onPick(book)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl p-2 text-left active:bg-surface-2"><BookLine book={book} /></button>
          </li>
        ))}
      </ul>
    </div>
  )
}
