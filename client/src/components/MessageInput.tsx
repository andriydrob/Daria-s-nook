import { useState } from 'react'
import { errorMessage } from '../lib/forms'
import { SendIcon } from './icons'

type Props = { label: string; sendLabel: string; maxLength: number; onSend: (body: string) => void | Promise<unknown> }

/** One-line composer at the bottom of a discussion or a chat, above the tab bar. Keeps the text if sending fails. */
export function MessageInput({ label, sendLabel, maxLength, onSend }: Props) {
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim() || sending) return
    setSending(true)
    setError('')
    try {
      await onSend(body.trim())
      setBody('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={submit} className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] mt-auto bg-bg/90 px-4 py-3 backdrop-blur-md md:bottom-0">
      {error && <p role="alert" className="mb-2 text-sm text-accent">{error}</p>}
      <div className="flex items-end gap-2">
        {/* field-sizing grows the field with the text where supported; elsewhere it scrolls */}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={1}
          maxLength={maxLength}
          placeholder={label}
          aria-label={label}
          className="max-h-32 min-h-12 flex-1 resize-none rounded-3xl border border-line bg-surface px-4 py-3 text-base [field-sizing:content] placeholder:text-ink-muted focus:border-accent focus:outline-none"
        />
        <button type="submit" disabled={!body.trim() || sending} aria-label={sendLabel} className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-50">
          <SendIcon />
        </button>
      </div>
    </form>
  )
}
