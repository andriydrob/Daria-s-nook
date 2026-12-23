import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { t } from '../i18n/uk'
import { useOnline } from '../lib/offline'
import { syncPush } from '../lib/push'
import { BottomNav } from './BottomNav'
import { buttonClass } from './buttonStyles'

// Where each history entry was scrolled to. The browser restores this only for the page itself, not for our container
const scrollPositions = new Map<string, number>()

export function AppLayout() {
  const { key } = useLocation()
  const scroller = useRef<HTMLDivElement>(null)
  // Before paint: "back" shows the screen where it was left, a new screen starts at the top
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scrollPositions.get(key) ?? 0
  }, [key])

  const { status } = useAuth()
  const online = useOnline()
  const signedIn = status === 'signedIn'
  useEffect(() => {
    if (signedIn) void syncPush().catch(() => {}) // best effort: the next start tries again
  }, [signedIn])

  return (
    <>
      {/* The app scrolls in its own container, not the page: iOS won't hide the page's scroll indicator (see .nook-scroller) */}
      <div ref={scroller} onScroll={(e) => scrollPositions.set(key, e.currentTarget.scrollTop)} id="scroller" className="nook-scroller">
        {!online && (
          <p role="status" className="sticky top-0 z-30 bg-forest px-4 pt-[calc(env(safe-area-inset-top)+0.25rem)] pb-1 text-center text-sm font-semibold text-bg">
            {t.common.offline}
          </p>
        )}
        {/* Bottom padding keeps content above the tab bar; on md+ the bar moves to the left side */}
        <main className="mx-auto min-h-dvh max-w-2xl pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8 md:pl-24 lg:max-w-3xl">
          <Outlet />
        </main>
      </div>
      {signedIn ? (
        <BottomNav />
      ) : (
        status === 'signedOut' && (
          // Public pages (shared profile or book link): invite to join instead of the tab bar
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-line bg-surface/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] backdrop-blur-md">
            <p className="flex-1 text-sm text-ink-muted">{t.auth.joinCta}</p>
            <Link to="/register" className={buttonClass()}>{t.auth.register}</Link>
          </div>
        )
      )}
    </>
  )
}
