import { beforeEach, expect, it, vi } from 'vitest'
import { endpoints } from '../api/endpoints'
import { syncAppearance } from './appearance'

const saved = { theme: 'dark', palette: 'sea', text: 'l', hues: { accent: 1, bg: 2, forest: 3, wood: 4 } } as const

beforeEach(() => localStorage.clear())

it('restores the look from the account only on a device without its own', () => {
  localStorage.setItem('nook-theme', 'light')
  syncAppearance(saved)
  expect(localStorage.getItem('nook-theme')).toBe('light')

  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {}) // jsdom can't reload
  syncAppearance(saved)
  expect(localStorage.getItem('nook-theme')).toBe('dark')
  expect(localStorage.getItem('nook-palette')).toBe('sea')
  expect(JSON.parse(localStorage.getItem('nook-hues')!)).toEqual(saved.hues)
})

it('uploads a look chosen before accounts kept it', () => {
  vi.useFakeTimers()
  const update = vi.spyOn(endpoints, 'updateSettings').mockResolvedValue({} as never)
  localStorage.setItem('nook-theme', 'dark')
  syncAppearance(null)
  vi.runAllTimers()
  expect(update).toHaveBeenCalledWith({ appearance: expect.objectContaining({ theme: 'dark', palette: 'terracotta' }) })
  vi.useRealTimers()
})
