import { useEffect, useState } from 'react'
import { t } from '../i18n/uk'
import { Button } from './Button'
import { CloseIcon, ShareIcon } from './icons'

// Chrome/Android fire this event; it isn't in TypeScript's DOM types yet
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> }

const DISMISSED_KEY = 'nook-install-dismissed'
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
// iOS Safari has no install event: we can only explain the Share → Add to Home Screen steps
const isIosSafari = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent)

/** Small, dismissible "add to home screen" card. Never shown again after "Не зараз" or once installed. */
export function InstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [visible, setVisible] = useState(() => !isStandalone() && !localStorage.getItem(DISMISSED_KEY) && isIosSafari())

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault() // stop Chrome's own mini-infobar, we show our cozier card instead
      if (localStorage.getItem(DISMISSED_KEY)) return
      setEvent(e as BeforeInstallPromptEvent)
      setVisible(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  if (!visible) return null

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, '1')
    setVisible(false)
  }

  return (
    <aside aria-labelledby="install-title" className="relative mx-4 mb-4 flex gap-4 rounded-card bg-forest-soft p-4 pr-12 text-ink">
      <img src="/icon.svg" alt="" className="size-14 shrink-0 rounded-2xl shadow-soft" />
      <div className="flex flex-col gap-1">
        <h2 id="install-title" className="font-serif font-semibold">{t.install.title}</h2>
        <p className="text-sm text-ink-muted">
          {event ? t.install.text : <>{t.install.iosText} <ShareIcon className="inline size-4 align-text-bottom" /></>}
        </p>
        {event && (
          <Button variant="primary" className="mt-2 self-start" onClick={async () => { await event.prompt(); dismiss() }}>
            {t.install.action}
          </Button>
        )}
      </div>
      <button type="button" onClick={dismiss} aria-label={t.install.dismiss} className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full text-ink-muted">
        <CloseIcon />
      </button>
    </aside>
  )
}
