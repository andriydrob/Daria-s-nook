import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../i18n/uk'
import { CloseIcon } from './icons'

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode }

/**
 * Bottom sheet built on the native <dialog>: focus trap, Esc to close and the inert background come for free.
 * On wide screens it becomes a centered card.
 */
export function Sheet({ open, onClose, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog?.open) {
      dialog?.showModal()
      // Content is rendered while the sheet is closed, so React's autoFocus has already fired: focus on open instead
      dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && dialog?.open) dialog.close()
  }, [open])

  // iOS doesn't shrink the page for the on-screen keyboard, it just covers the bottom of it.
  // visualViewport tells how much is hidden; the sheet is lifted by exactly that much.
  useEffect(() => {
    const viewport = window.visualViewport
    const dialog = ref.current
    if (!open || !viewport || !dialog) return
    const update = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      dialog.style.setProperty('--keyboard', `${Math.round(covered)}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      dialog.style.removeProperty('--keyboard')
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> element itself, not on its content
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="nook-sheet m-0 mt-auto mb-[var(--keyboard,0px)] max-h-[calc(90dvh-var(--keyboard,0px))] w-full max-w-none overflow-y-auto rounded-t-[1.75rem] bg-surface p-0 text-ink shadow-soft
                 backdrop:bg-black/40 md:m-auto md:max-w-lg md:rounded-[1.75rem]"
    >
      <div className="px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line md:hidden" />
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t.common.close} className="flex size-11 items-center justify-center rounded-full text-ink-muted active:bg-surface-2">
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
