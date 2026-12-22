import { useEffect, useState } from 'react'

export type ThemePreference = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'nook-theme'
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function apply(pref: ThemePreference) {
  const dark = pref === 'dark' || (pref === 'system' && darkQuery().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  // Keeps the browser/status bar color in sync with the app background.
  // iOS Safari ignores a changed content attribute until reload, so swap in a fresh <meta> to force a repaint.
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  // Read from CSS, so a custom palette's tinted background is matched too
  meta.content = getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim() || (dark ? '#1c1714' : '#fbf5ec')
  document.querySelector('meta[name=theme-color]')?.remove()
  document.head.append(meta)
  // Safari re-samples the status bar color only on scroll/navigation: nudge the page 1px and back
  const scroller = document.getElementById('scroller') ?? window
  requestAnimationFrame(() => {
    scroller.scrollBy(0, 1)
    requestAnimationFrame(() => scroller.scrollBy(0, -1))
  })
}

/** Theme preference persisted in localStorage; "system" follows the OS setting live. */
export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(
    () => (localStorage.getItem(STORAGE_KEY) as ThemePreference | null) ?? 'system',
  )

  useEffect(() => {
    apply(preference)
    if (preference === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, preference)

    if (preference !== 'system') return
    const query = darkQuery()
    const onChange = () => apply('system')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [preference])

  return { preference, setPreference }
}
