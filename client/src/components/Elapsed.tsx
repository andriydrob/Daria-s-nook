import { stopwatch } from '../lib/format'
import { useNow } from '../lib/useNow'

/** Live "0:12:05" since `since`. Only this small component re-renders every second, not the whole page. */
export function Elapsed({ since, className }: { since: string; className?: string }) {
  const now = useNow()
  return (
    <time dateTime={since} className={`tabular-nums ${className ?? ''}`}>
      {stopwatch((now - Date.parse(since)) / 1000)}
    </time>
  )
}
