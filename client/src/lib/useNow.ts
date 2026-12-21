import { useEffect, useState } from 'react'

/** Current time that re-renders every second while `running`, for live timers. */
export function useNow(running = true) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])
  return now
}
