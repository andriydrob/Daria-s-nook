import type { ReadingSession } from '@shared/types'

export type Animal = 'snail' | 'turtle' | 'hedgehog' | 'fox' | 'cheetah'
export type TimeOfDay = 'owl' | 'lark' | 'day'
export type Style = 'marathon' | 'sprint' | 'steady'

/** Pages per hour → reading animal. A typical paperback takes 30–60 pages an hour. */
export function animalFor(pagesPerHour: number): Animal {
  if (pagesPerHour < 15) return 'snail'
  if (pagesPerHour < 30) return 'turtle'
  if (pagesPerHour < 45) return 'hedgehog'
  if (pagesPerHour < 70) return 'fox'
  return 'cheetah'
}

/** When most sittings start, in the reader's own time zone. */
export function timeOfDayFor(sessions: Pick<ReadingSession, 'startedAt'>[]): TimeOfDay | null {
  if (!sessions.length) return null
  const counts: Record<TimeOfDay, number> = { owl: 0, lark: 0, day: 0 }
  for (const s of sessions) {
    const hour = new Date(s.startedAt).getHours()
    counts[hour >= 21 || hour < 4 ? 'owl' : hour < 10 ? 'lark' : 'day']++
  }
  return (Object.keys(counts) as TimeOfDay[]).reduce((best, key) => (counts[key] > counts[best] ? key : best), 'day')
}

/** Long or short sittings on average; sittings under a minute are taps, not reading. */
export function styleFor(sessions: Pick<ReadingSession, 'minutes'>[]): Style | null {
  const real = sessions.filter((s) => s.minutes >= 1)
  if (!real.length) return null
  const average = real.reduce((sum, s) => sum + s.minutes, 0) / real.length
  return average >= 45 ? 'marathon' : average < 15 ? 'sprint' : 'steady'
}

/** At this pace (pages per reading day so far), on which day the last page is turned. */
export function finishForecast(sessions: Pick<ReadingSession, 'startedAt' | 'startPage' | 'endPage'>[], pagesLeft: number, today = new Date()): Date | null {
  const pages = sessions.reduce((sum, s) => sum + s.endPage - s.startPage, 0)
  const days = new Set(sessions.map((s) => new Date(s.startedAt).toDateString())).size
  if (pages <= 0 || pagesLeft <= 0 || !days) return null
  const date = new Date(today)
  date.setDate(date.getDate() + Math.ceil(pagesLeft / (pages / days)))
  return date
}

export const WORDS_PER_PAGE = 250 // a common estimate for a printed page
export const EPISODE_MINUTES = 45
