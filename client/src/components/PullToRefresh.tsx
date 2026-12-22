import { useRef, useState, type ReactNode } from 'react'
import { t } from '../i18n/uk'

const THRESHOLD = 72 // px of pull needed to trigger a refresh

/**
 * Native-style pull-to-refresh for touch screens. (Body has overscroll-behavior: none,
 * so the browser's own pull-to-reload doesn't fight with this one.)
 * Keyboard and mouse users aren't left out: data also refreshes when the screen regains focus.
 */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const startY = useRef<number | null>(null)

  const onTouchStart = (e: React.TouchEvent) => {
    const scrolled = e.currentTarget.closest('#scroller')?.scrollTop ?? window.scrollY
    startY.current = scrolled <= 0 && !refreshing ? (e.touches[0]?.clientY ?? null) : null
    setDragging(startY.current !== null)
  }
  const onTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null) return
    const dy = (e.touches[0]?.clientY ?? 0) - startY.current
    setPull(dy > 0 ? Math.min(dy * 0.5, THRESHOLD * 1.5) : 0) // 0.5 = "rubber band" resistance
  }
  const onTouchEnd = async () => {
    const shouldRefresh = pull >= THRESHOLD
    startY.current = null
    setDragging(false)
    setPull(0)
    if (!shouldRefresh) return
    setRefreshing(true)
    await onRefresh().finally(() => setRefreshing(false))
  }

  const offset = refreshing ? 48 : pull
  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
      <div
        aria-live="polite"
        className="flex items-end justify-center overflow-hidden text-sm font-semibold text-ink-muted transition-[height] duration-200"
        style={{ height: offset, transitionDuration: dragging ? '0ms' : undefined /* follow the finger */ }}
      >
        {(pull > 0 || refreshing) && (
          <span className="flex items-center gap-2 pb-3">
            <span aria-hidden="true" className={`size-4 rounded-full border-2 border-accent border-t-transparent ${refreshing ? 'animate-spin' : ''}`} style={{ transform: `rotate(${pull * 4}deg)` }} />
            {refreshing ? t.common.refreshing : pull >= THRESHOLD ? t.common.release : t.common.pulling}
          </span>
        )}
      </div>
      {children}
    </div>
  )
}
