import { describe, expect, it } from 'vitest'
import { animalFor, finishForecast, styleFor, timeOfDayFor } from './readerProfile'

const at = (hour: number, day = 10) => new Date(2026, 11, day, hour).toISOString()

describe('reader profile', () => {
  it('picks the animal by pages per hour', () => {
    expect([5, 20, 40, 60, 120].map(animalFor)).toEqual(['snail', 'turtle', 'hedgehog', 'fox', 'cheetah'])
  })

  it('finds when most sittings start', () => {
    expect(timeOfDayFor([{ startedAt: at(23) }, { startedAt: at(1) }, { startedAt: at(14) }])).toBe('owl')
    expect(timeOfDayFor([{ startedAt: at(7) }])).toBe('lark')
    expect(timeOfDayFor([])).toBeNull()
  })

  it('ignores sittings under a minute when judging the style', () => {
    expect(styleFor([{ minutes: 60 }, { minutes: 0 }])).toBe('marathon')
    expect(styleFor([{ minutes: 5 }, { minutes: 10 }])).toBe('sprint')
    expect(styleFor([{ minutes: 0 }])).toBeNull()
  })

  it('forecasts the finish from pages per reading day', () => {
    // 40 pages over 2 reading days = 20 a day; 100 left → 5 more days
    const sessions = [
      { startedAt: at(20, 1), startPage: 0, endPage: 30 },
      { startedAt: at(20, 2), startPage: 30, endPage: 40 },
    ]
    expect(finishForecast(sessions, 100, new Date(2026, 11, 10))?.getDate()).toBe(15)
    expect(finishForecast([], 100)).toBeNull()
  })
})
