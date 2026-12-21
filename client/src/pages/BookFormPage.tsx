import { bookInputSchema } from '@shared/schemas'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { BookCover } from '../components/BookCover'
import { Button } from '../components/Button'
import { ErrorState } from '../components/ErrorState'
import { ImagePicker } from '../components/ImagePicker'
import { PageHeader } from '../components/PageHeader'
import { Skeleton } from '../components/Skeleton'
import { FormError, TextArea, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorsFrom, validate, type FieldErrors } from '../lib/forms'

type Values = { title: string; authors: string; year: string; pages: string; description: string; coverUrl: string | null }

/** Add a book that isn't in any catalog, or edit one you added. */
export function BookFormPage() {
  const { id } = useParams()
  const existing = useQuery({ queryKey: keys.book(id ?? ''), queryFn: () => endpoints.book(id!), enabled: !!id })

  if (id && existing.isPending) return <><PageHeader title={t.book.editTitle} back /><div className="px-5"><Skeleton className="h-96" /></div></>
  if (id && existing.isError) return <><PageHeader title={t.book.editTitle} back /><ErrorState error={existing.error} /></>

  const b = existing.data
  return (
    <BookForm
      bookId={id}
      initial={{
        title: b?.title ?? '',
        authors: b?.authors.join(', ') ?? '',
        year: b?.firstPublishYear?.toString() ?? '',
        pages: b?.pageCount?.toString() ?? '',
        description: b?.description ?? '',
        coverUrl: b?.coverUrl ?? null,
      }}
    />
  )
}

function BookForm({ bookId, initial }: { bookId?: string; initial: Values }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const set = (field: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [field]: e.target.value }))

  const save = useMutation({
    mutationFn: (input: Parameters<typeof endpoints.createBook>[0]) => (bookId ? endpoints.updateBook(bookId, input) : endpoints.createBook(input)),
    onSuccess: (book) => {
      queryClient.setQueryData(keys.book(book.id), book)
      navigate(`/books/${book.id}`, { replace: true })
    },
    onError: (err) => setErrors({ ...errorsFrom(err).fields, _: errorsFrom(err).message }),
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const result = validate(bookInputSchema, {
      title: values.title,
      authors: values.authors.split(',').map((a) => a.trim()).filter(Boolean),
      description: values.description.trim() || null,
      firstPublishYear: values.year ? Number(values.year) : null,
      pageCount: values.pages ? Number(values.pages) : null,
      coverUrl: values.coverUrl,
    })
    setErrors(result.errors ?? {})
    if (result.data) save.mutate(result.data)
  }

  return (
    <>
      <PageHeader title={bookId ? t.book.editTitle : t.book.newTitle} back />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5 px-5 pb-10">
        <ImagePicker bucket="covers" label={values.coverUrl ? t.book.changeCover : t.book.chooseCover} onUploaded={(url) => setValues((v) => ({ ...v, coverUrl: url }))}>
          <BookCover title={values.title || t.book.newTitle} author={values.authors} url={values.coverUrl} className="w-32" />
        </ImagePicker>
        {errors.coverUrl && <p className="text-center text-sm text-accent">{errors.coverUrl}</p>}
        <TextField label={t.book.title} value={values.title} onChange={set('title')} error={errors.title} maxLength={300} />
        <TextField label={t.book.authors} hint={t.book.authorsHint} value={values.authors} onChange={set('authors')} error={errors.authors} />
        <TextField label={t.book.year} value={values.year} onChange={set('year')} error={errors.firstPublishYear} inputMode="numeric" pattern="-?[0-9]*" />
        <TextField label={t.book.pages} value={values.pages} onChange={set('pages')} error={errors.pageCount} inputMode="numeric" pattern="[0-9]*" />
        <TextArea label={t.book.description} value={values.description} onChange={set('description')} error={errors.description} rows={6} maxLength={5000} />
        <FormError message={errors._} />
        <Button type="submit" disabled={save.isPending}>{save.isPending ? t.common.saving : t.common.save}</Button>
      </form>
    </>
  )
}
