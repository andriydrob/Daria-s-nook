import { postSchema } from '@shared/schemas'
import type { BookSummary } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { endpoints, keys } from '../api/endpoints'
import { t } from '../i18n/uk'
import { authorsLine } from '../lib/format'
import { errorsFrom, validate } from '../lib/forms'
import { uploadImage } from '../lib/images'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { BookCover } from './BookCover'
import { Button } from './Button'
import { CloseIcon, ImageIcon, PlusIcon } from './icons'
import { Sheet } from './Sheet'
import { FormError, TextArea } from './TextField'

/** New post: text and/or a photo and, if it's about a book, the book. */
export function ComposeSheet({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [body, setBody] = useState('')
  const [book, setBook] = useState<BookSummary | null>(null)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const fileId = useId()
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null)
  const uploaded = useRef<{ file: File; url: string } | null>(null) // publishing again after an error must not upload it twice
  const changePhoto = (file: File | null) => {
    if (photo) URL.revokeObjectURL(photo.preview)
    setPhoto(file && { file, preview: URL.createObjectURL(file) })
  }

  const publish = useMutation({
    mutationFn: async (text: string) => {
      if (photo && uploaded.current?.file !== photo.file) uploaded.current = { file: photo.file, url: await uploadImage('notes', photo.file, 1280) }
      return endpoints.createPost({ body: text, bookId: book?.id, imageUrl: photo && uploaded.current?.url })
    },
    onSuccess: () => {
      changePhoto(null)
      void queryClient.invalidateQueries({ queryKey: keys.posts })
      onClose()
    },
  })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const result = validate(postSchema, { body, bookId: book?.id, imageUrl: photo?.preview })
    setError(result.errors?.body ?? '')
    if (result.data) publish.mutate(result.data.body)
  }
  const failure = publish.isError ? errorsFrom(publish.error) : null
  // A photo that can't be read or uploaded fails with a ready message of its own (lib/images.ts)
  const failureMessage = publish.error instanceof ApiError ? failure?.message || failure?.fields.imageUrl : publish.error?.message

  return (
    <Sheet open onClose={onClose} title={t.posts.newPost}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextArea label={t.posts.body} placeholder={t.posts.placeholder} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={5} error={error || failure?.fields.body} data-autofocus />
        {photo ? (
          <div className="relative self-start">
            <img src={photo.preview} alt="" className="max-h-52 rounded-2xl" />
            <button type="button" onClick={() => changePhoto(null)} aria-label={t.posts.removePhoto} className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-full bg-black/60 text-white"><CloseIcon /></button>
          </div>
        ) : (
          <div className="rounded-full has-focus-visible:outline-2 has-focus-visible:outline-accent">
            <label htmlFor={fileId} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full font-semibold text-forest"><ImageIcon /> {t.posts.addPhoto}</label>
            <input
              id={fileId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = '' // allow picking the same file again
                if (file) changePhoto(file)
              }}
            />
          </div>
        )}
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
        <FormError message={failureMessage} />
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
