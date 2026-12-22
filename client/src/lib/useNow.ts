import { useEffect, useState } from 'react'

/** Current time that re-renders every second while `running`, for live timers. */
export function useNow(running = true) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    // Catch up right away: after a pause the last value is stale, and the timer would jump on the next tick
    const first = setTimeout(() => setNow(Date.now()), 0)
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [running])
  return now
}
