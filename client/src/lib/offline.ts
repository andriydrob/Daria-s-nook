import { useSyncExternalStore } from 'react'

/** Cache name shared with the service worker (src/sw.ts) for API responses. */
export const API_CACHE = 'nook-api'

const subscribe = (onChange: () => void) => {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
