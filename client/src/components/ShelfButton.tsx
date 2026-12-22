import type { ShelfItem, ShelfStatus } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { endpoints, keys } from '../api/endpoints'
import { useMe } from '../auth/AuthContext'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { CheckIcon, ChevronIcon } from './icons'
import { Sheet } from './Sheet'

const STATUSES: ShelfStatus[] = ['reading', 'want_to_read', 'read']

/** Every book on my shelves, to show the right status on search results. Shared by all buttons on the screen. */
function useMyStatuses() {
  const shelf = useQuery({ queryKey: [...keys.myShelf, 'all'], queryFn: () => endpoints.myShelf({}), staleTime: 60_000 })
  // Keyed by both our id and the catalogue id, because search results may carry either
  return new Map(shelf.data?.flatMap((item: ShelfItem) => [[item.book.id, item.status], [item.catalogRef ?? item.book.id, item.status]]))
}

/**
 * Split button under a book: the big part adds it as "want to read" in one tap,
 * the arrow (or the button itself, once shelved) opens the status picker.
 */
export function ShelfButton({ bookId, title }: { bookId: string; title: string }) {
  const me = useMe()
  const queryClient = useQueryClient()
  const known = useMyStatuses().get(bookId)
  // What was picked here wins until the shelf query catches up
  const [picked, setPicked] = useState<ShelfStatus | null | undefined>(undefined)
  const status = picked === undefined ? known : picked
  const [choosing, setChoosing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)

  const refresh = () =>
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.myShelf }),
      queryClient.invalidateQueries({ queryKey: keys.book(bookId), exact: true }),
      queryClient.invalidateQueries({ queryKey: keys.profile(me.username) }),
    ])
  const save = useMutation({
    mutationFn: async (next: ShelfStatus | null) => {
      if (next) await endpoints.saveShelfEntry(bookId, { status: next })
      else await endpoints.removeFromShelf(bookId)
    },
    onMutate: (next): { previous: ShelfStatus | null } => {
      const previous = status ?? null
      setPicked(next) // the button changes at once
      setChoosing(false)
      setConfirmRemove(false)
      return { previous }
    },
    onError: (_err, _next, context) => setPicked(context?.previous ?? null),
    onSuccess: refresh,
  })

  const half = 'flex min-h-11 items-center justify-center font-semibold transition-transform active:scale-[0.98] disabled:opacity-60'
  const colors = status ? 'bg-surface-2 text-ink' : 'bg-forest text-bg'

  return (
    // Clicks stay here: in the Add sheet a click on a result row also closes the sheet
    <div onClick={(e) => e.stopPropagation()}>
      <div className={`flex overflow-hidden rounded-full ${colors}`}>
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => (status ? setChoosing(true) : save.mutate('want_to_read'))}
          className={`${half} flex-1 gap-2 px-4`}
        >
          {status && <CheckIcon className="size-5" />}
          {t.shelf.status[status ?? 'want_to_read']}
        </button>
        <button
          type="button"
          onClick={() => setChoosing(true)}
          aria-label={t.shelf.quickStatus(title)}
          className={`${half} w-14 border-l ${status ? 'border-line' : 'border-white/25'}`}
        >
          <ChevronIcon aria-hidden="true" className="size-5 rotate-90" />
        </button>
      </div>
      {save.isError && <p role="alert" className="mt-1 text-sm text-accent">{errorMessage(save.error)}</p>}

      {choosing && (
        <Sheet open onClose={() => setChoosing(false)} title={t.shelf.quickStatus(title)}>
          <ul className="flex flex-col">
            {STATUSES.map((value) => (
              <li key={value}>
                <button
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => save.mutate(value)}
                  className="flex min-h-14 w-full items-center justify-between border-b border-line text-left text-lg font-semibold"
                >
                  {t.shelf.status[value]}
                  <span
                    aria-hidden="true"
                    className={`flex size-7 items-center justify-center rounded-full border-2 ${status === value ? 'border-accent bg-accent text-on-accent' : 'border-line'}`}
                  >
                    {status === value && <CheckIcon className="size-4" />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {status && (
            // Two taps: removing also drops the rating and the private note
            <button type="button" onClick={() => (confirmRemove ? save.mutate(null) : setConfirmRemove(true))} className="mt-3 min-h-12 w-full font-semibold text-accent">
              {confirmRemove ? t.shelf.removeConfirm : t.shelf.remove}
            </button>
          )}
        </Sheet>
      )}
    </div>
  )
}
