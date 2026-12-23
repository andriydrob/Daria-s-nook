import { PALETTES, TEXT_SIZES } from '@shared/schemas'
import type { Appearance } from '@shared/types'
import { useEffect, useState } from 'react'
import { endpoints } from '../api/endpoints'

export type Palette = (typeof PALETTES)[number]

export type TextSize = (typeof TEXT_SIZES)[number]

/**
 * A look setting kept on this device: saved in localStorage and mirrored to a data-* attribute on <html>,
 * which the CSS reads. index.html applies the same keys before the first paint, so there's no flash.
 */
function useHtmlSetting<T extends string>(storageKey: string, attribute: 'palette' | 'text', fallback: T, allowed: readonly T[]) {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(storageKey) as T | null
    return saved && allowed.includes(saved) ? saved : fallback
  })
  useEffect(() => {
    const root = document.documentElement
    if (value === fallback) {
      localStorage.removeItem(storageKey)
      delete root.dataset[attribute]
    } else {
      localStorage.setItem(storageKey, value)
      root.dataset[attribute] = value
    }
  }, [storageKey, attribute, fallback, value])
  return [value, setValue] as const
}

/** Hues (0–360) of the "custom" palette. index.css turns them into colours for the light and dark theme. */
export const HUE_KEYS = ['accent', 'bg', 'forest', 'wood'] as const
export type HueKey = (typeof HUE_KEYS)[number]
export type Hues = Record<HueKey, number>
export const DEFAULT_HUES: Hues = { accent: 40, bg: 80, forest: 160, wood: 55 }
const HUES_KEY = 'nook-hues'
const THEME_KEY = 'nook-theme' // written by useTheme
const PALETTE_KEY = 'nook-palette'
const TEXT_KEY = 'nook-text'

function readHues(): Hues {
  try {
    return { ...DEFAULT_HUES, ...(JSON.parse(localStorage.getItem(HUES_KEY) ?? '{}') as Partial<Hues>) }
  } catch {
    return DEFAULT_HUES
  }
}

/** Hue sliders, applied live as --h-* variables on <html> (index.html restores them before the first paint). */
export function useCustomHues(palette: Palette) {
  const [hues, setHues] = useState(readHues)
  useEffect(() => {
    for (const key of HUE_KEYS) document.documentElement.style.setProperty(`--h-${key}`, String(hues[key]))
    localStorage.setItem(HUES_KEY, JSON.stringify(hues))
    // Status bar follows the (possibly tinted) background
    const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]')
    if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim()
  }, [hues, palette]) // palette too: switching it changes the background under the status bar
  return [hues, setHues] as const
}

export const usePalette = () => useHtmlSetting<Palette>(PALETTE_KEY, 'palette', 'terracotta', PALETTES)
export const useTextSize = () => useHtmlSetting<TextSize>(TEXT_KEY, 'text', 'm', TEXT_SIZES)

let saveTimer: ReturnType<typeof setTimeout> | undefined

/** Copies this device's look to the account. Delayed: a hue slider fires dozens of changes per second. */
export function saveAppearance() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const appearance = {
      theme: localStorage.getItem(THEME_KEY) ?? 'system',
      palette: localStorage.getItem(PALETTE_KEY) ?? 'terracotta',
      text: localStorage.getItem(TEXT_KEY) ?? 'm',
      hues: readHues(),
    } as Appearance // the server validates it
    endpoints.updateSettings({ appearance }).catch(() => {}) // best effort: the look still works on this device
  }, 600)
}

/**
 * localStorage is lost with a new address (every Vercel deployment has its own) or when the browser clears it.
 * Such a device takes the look from the account; a device that has its own look keeps it.
 */
export function syncAppearance(saved: Appearance | null) {
  // The Appearance screen always writes the hues, so "all defaults" also counts as a choice
  const hasOwnLook = [THEME_KEY, PALETTE_KEY, TEXT_KEY, HUES_KEY].some((key) => localStorage.getItem(key) !== null)
  if (hasOwnLook) {
    if (!saved) saveAppearance() // chosen before looks were kept in the account
    return
  }
  if (!saved) return
  localStorage.setItem(THEME_KEY, saved.theme)
  localStorage.setItem(PALETTE_KEY, saved.palette)
  localStorage.setItem(TEXT_KEY, saved.text)
  localStorage.setItem(HUES_KEY, JSON.stringify(saved.hues))
  window.location.reload() // index.html applies all of it before the first paint
}
