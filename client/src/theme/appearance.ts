import { useEffect, useState } from 'react'

export const PALETTES = ['terracotta', 'forest', 'lavender', 'sea', 'berry', 'custom'] as const
export type Palette = (typeof PALETTES)[number]

export const TEXT_SIZES = ['m', 'l', 'xl'] as const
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

export const usePalette = () => useHtmlSetting<Palette>('nook-palette', 'palette', 'terracotta', PALETTES)
export const useTextSize = () => useHtmlSetting<TextSize>('nook-text', 'text', 'm', TEXT_SIZES)
