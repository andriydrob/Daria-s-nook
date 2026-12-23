import { REPORT_REASONS } from '@shared/schemas'
import type { UserLite } from '@shared/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { endpoints } from '../api/endpoints'
import { t } from '../i18n/uk'
import { errorMessage } from '../lib/forms'
import { Button } from './Button'
import { MoreIcon } from './icons'
import { Sheet } from './Sheet'
import { FormError, TextArea } from './TextField'

type Target = { user: Pick<UserLite, 'username' | 'displayName'>; postId?: string }

/** Blocking changes nearly every screen (feeds, chats, search, profile), so everything cached is refreshed. */
function useSetBlocked(username: string, onSuccess?: () => void) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (blocked: boolean) => endpoints.setBlocked(username, blocked),
    onSuccess: () => {
      onSuccess?.()
      return queryClient.invalidateQueries()
    },
  })
}

export function UnblockButton({ username }: { username: string }) {
  const block = useSetBlocked(username)
  return (
    <div className="flex flex-col gap-1">
      <Button variant="secondary" disabled={block.isPending} onClick={() => block.mutate(false)}>{t.moderation.unblock}</Button>
      {block.isError && <p role="alert" className="text-sm text-accent">{errorMessage(block.error)}</p>}
    </div>
  )
}

/** "…" next to someone else's post, profile or chat: report or block. */
export function ModerationButton({ user, postId, className = '' }: Target & { className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={t.moderation.more(user.displayName)} onClick={() => setOpen(true)} className={`flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted active:bg-surface-2 ${className}`}>
        <MoreIcon />
      </button>
      {open && <ModerationSheet user={user} postId={postId} onClose={() => setOpen(false)} />}
    </>
  )
}

function ModerationSheet({ user, postId, onClose }: Target & { onClose: () => void }) {
  const [step, setStep] = useState<'menu' | 'report' | 'reported' | 'block'>('menu')
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>('spam')
  const [details, setDetails] = useState('')
  const block = useSetBlocked(user.username, onClose)
  const report = useMutation({
    mutationFn: () => endpoints.report({ ...(postId ? { postId } : { username: user.username }), reason, details }),
    onSuccess: () => setStep('reported'),
  })
  const titles = { menu: user.displayName, report: t.moderation.report, reported: t.moderation.report, block: t.moderation.blockTitle(user.displayName) }

  return (
    <Sheet open onClose={onClose} title={titles[step]}>
      {step === 'report' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            report.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold text-ink-muted">{t.moderation.reason}</legend>
            {REPORT_REASONS.map((r) => (
              <label key={r} className="flex min-h-12 cursor-pointer items-center justify-between rounded-2xl bg-surface-2 px-4 has-checked:ring-2 has-checked:ring-accent">
                {t.moderation.reasons[r]}
                <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-accent" />
              </label>
            ))}
          </fieldset>
          <TextArea label={t.moderation.details} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={2} />
          <FormError message={report.isError ? errorMessage(report.error) : undefined} />
          <Button type="submit" disabled={report.isPending}>{t.moderation.sendReport}</Button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          {step === 'menu' && <Button variant="secondary" onClick={() => setStep('report')}>{t.moderation.report}</Button>}
          {step === 'reported' && <p role="status">{t.moderation.reported}</p>}
          {step === 'block' && <p>{t.moderation.blockText}</p>}
          <FormError message={block.isError ? errorMessage(block.error) : undefined} />
          {/* The first tap explains what blocking does, the second one blocks */}
          <Button variant={step === 'block' ? 'primary' : 'secondary'} disabled={block.isPending} onClick={() => (step === 'block' ? block.mutate(true) : setStep('block'))}>{t.moderation.block}</Button>
        </div>
      )}
    </Sheet>
  )
}
