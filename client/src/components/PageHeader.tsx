import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { t } from '../i18n/uk'
import { animateNextBack } from '../lib/backSwipe'
import { BackIcon } from './icons'

type Props = { title: string; back?: boolean; action?: ReactNode; children?: ReactNode; large?: boolean }

/** Sticky screen title. Top padding includes the notch / status bar area (safe-area-inset-top). */
export function PageHeader({ title, back, action, children, large = !back }: Props) {
  const navigate = useNavigate()
  // A deep link has no history to go back to: fall back to the home screen
  const goBack = () => (window.history.state?.idx > 0 ? (animateNextBack(), navigate(-1)) : navigate('/', { replace: true }))

  return (
    <header className="sticky top-0 z-10 bg-bg/90 px-5 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 backdrop-blur-md">
      <div className="flex min-h-11 items-center gap-2">
        {back && (
          <button type="button" onClick={goBack} aria-label={t.common.back} className="-ml-2 flex size-11 items-center justify-center rounded-full text-ink active:bg-surface-2">
            <BackIcon />
          </button>
        )}
        <h1 className={`min-w-0 flex-1 truncate font-semibold tracking-tight ${large ? 'text-3xl' : 'text-xl'}`}>{title}</h1>
        {action}
      </div>
      {children}
    </header>
  )
}
