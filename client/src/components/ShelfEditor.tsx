import { shelfEntrySchema } from '@shared/schemas'
import type { BookDetails, ShelfStatus } from '@shared/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useMe } from '../auth/AuthContext'
import { endpoints, keys } from '../api/endpoints'
import { t } from '../i18n/uk'
import { errorsFrom, validate, type FieldErrors } from '../lib/forms'
import { Button } from './Button'
import { SegmentedControl } from './SegmentedControl'
import { Sheet } from './Sheet'
import { StarRatingInput } from './StarRating'
import { FormError, TextArea, TextField } from './TextField'

const statusOptions = Object.entries(t.shelf.status) as [ShelfStatus, string][]
const today = () => new Date().toISOString().slice(0, 10)

type Props = { book: BookDetails; open: boolean; onClose: () => void; initialStatus?: ShelfStatus }

/** Bottom sheet to add a book to the shelf or change status, rating, dates and the private note. */
export function ShelfEditor({ book, open, onClose, initialStatus }: Props) {
  const me = useMe()
  const queryClient = useQueryClient()
  const entry = book.myShelf
  const [status, setStatus] = useState<ShelfStatus>(initialStatus ?? entry?.status ?? 'want_to_read')
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null)
  const [startedAt, setStartedAt] = useState(entry?.startedAt ?? '')
  const [finishedAt, setFinishedAt] = useState(entry?.finishedAt ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [confirmRemove, setConfirmRemove] = useState(false)

  // Picking a status fills the matching date with today, visibly, so the user can still change it
  const changeStatus = (next: ShelfStatus) => {
    setStatus(next)
    if (next !== 'want_to_read' && !startedAt) setStartedAt(today())
    if (next === 'read' && !finishedAt) setFinishedAt(today())
  }

  // Not awaited: the sheet closes at once and the screens behind it refresh in the background.
  // exact: true, so the slow lazy description query (['book', id, 'description']) isn't refetched.
  const refreshAfterChange = () =>
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.book(book.id), exact: true }),
      queryClient.invalidateQueries({ queryKey: keys.myShelf }),
      queryClient.invalidateQueries({ queryKey: keys.profile(me.username) }),
      queryClient.invalidateQueries({ queryKey: keys.userShelf(me.username) }),
    ])

  const save = useMutation({
    mutationFn: (input: Parameters<typeof endpoints.saveShelfEntry>[1]) => endpoints.saveShelfEntry(book.id, input),
    onSuccess: () => {
      refreshAfterChange()
      onClose()
    },
    onError: (err) => setErrors({ ...errorsFrom(err).fields, _: errorsFrom(err).message }),
  })

  const remove = useMutation({
    mutationFn: () => endpoints.removeFromShelf(book.id),
    onSuccess: () => {
      refreshAfterChange()
      onClose()
    },
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const result = validate(shelfEntrySchema, {
      status,
      rating,
      startedAt: status === 'want_to_read' ? null : startedAt || null,
      finishedAt: status === 'read' ? finishedAt || null : null,
      note: note.trim() || null,
    })
    setErrors(result.errors ?? {})
    if (result.data) save.mutate(result.data)
  }

  return (
    <Sheet open={open} onClose={onClose} title={t.shelf.editorTitle}>
      <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <SegmentedControl name="status" label={t.shelf.statusLabel} value={status} options={statusOptions} onChange={changeStatus} />

        <div>
          <StarRatingInput label={t.shelf.rating} value={rating} onChange={setRating} />
          {rating !== null && (
            <button type="button" onClick={() => setRating(null)} className="mt-1 min-h-11 text-sm font-semibold text-ink-muted underline-offset-4 active:underline">
              {t.shelf.clearRating}
            </button>
          )}
        </div>

        {status !== 'want_to_read' && (
          <div className="grid grid-cols-2 gap-3">
            <TextField label={t.shelf.startedAt} type="date" value={startedAt} max={today()} onChange={(e) => setStartedAt(e.target.value)} error={errors.startedAt} />
            {status === 'read' && (
              <TextField label={t.shelf.finishedAt} type="date" value={finishedAt} max={today()} onChange={(e) => setFinishedAt(e.target.value)} error={errors.finishedAt} />
            )}
          </div>
        )}

        <TextArea label={t.shelf.note} hint={t.shelf.noteHint} placeholder={t.shelf.notePlaceholder} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} error={errors.note} />

        <FormError message={errors._} />
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? t.common.saving : t.common.save}
        </Button>

        {entry &&
          (confirmRemove ? (
            <div role="group" aria-label={t.shelf.remove} className="flex flex-col gap-2 rounded-2xl bg-accent-soft p-4">
              <p className="text-sm">{t.shelf.removeConfirm}</p>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={() => setConfirmRemove(false)}>{t.common.cancel}</Button>
                <Button className="flex-1" disabled={remove.isPending} onClick={() => remove.mutate()}>{t.shelf.remove}</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmRemove(true)}>{t.shelf.remove}</Button>
          ))}
      </form>
    </Sheet>
  )
}
