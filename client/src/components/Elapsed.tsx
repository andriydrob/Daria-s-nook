import { stopwatch } from '../lib/format'
import { useNow } from '../lib/useNow'

type Timer = { startedAt: string; pausedAt?: string | null; pausedSeconds?: number }

/** Live "0:12:05" of reading time (pauses excluded). Only this small component re-renders every second. */
export function Elapsed({ timer, className }: { timer: Timer; className?: string }) {
  const now = useNow(!timer.pausedAt)
  const end = timer.pausedAt ? Date.parse(timer.pausedAt) : now
  return (
    <time dateTime={timer.startedAt} className={`tabular-nums ${className ?? ''}`}>
      {stopwatch((end - Date.parse(timer.startedAt)) / 1000 - (timer.pausedSeconds ?? 0))}
    </time>
  )
}
