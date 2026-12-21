import type { Language } from '@shared/types'

const STORAGE_KEY = 'nook-lang'

/**
 * Interface language, read once at startup. Switching reloads the app: every screen then renders
 * in the new language without each component having to subscribe to a change.
 */
export const lang: Language = localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'uk'

/** For Intl formatters: dates, relative time, plural rules. */
export const locale = lang === 'en' ? 'en-GB' : 'uk'

export function setLanguage(next: Language) {
  if (next === lang) return
  if (next === 'uk') localStorage.removeItem(STORAGE_KEY)
  else localStorage.setItem(STORAGE_KEY, next)
  window.location.reload()
}

document.documentElement.lang = lang
