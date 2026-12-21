import { locale } from '../i18n/lang'
import { t } from '../i18n/uk'

const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
const steps: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

/** "5 хвилин тому", "вчора", "2 тижні тому". */
export function timeAgo(iso: string): string {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return t.common.justNow
}

export const formatDate = (iso: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Intl.DateTimeFormat(locale, options).format(new Date(iso))

/** Seconds → "0:12:05", like a stopwatch */
export function stopwatch(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds))
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Local calendar date "2026-12-21" of an ISO timestamp (the user's own day, not UTC). */
export const localDay = (iso: string | Date) => new Date(iso).toLocaleDateString('en-CA')

export const authorsLine = (authors: string[]) => authors.join(', ') || t.common.unknownAuthor
