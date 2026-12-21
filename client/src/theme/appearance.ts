import { useEffect, useState } from 'react'

export const PALETTES = ['terracotta', 'forest', 'lavender', 'sea', 'berry'] as const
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

export const usePalette = () => useHtmlSetting<Palette>('nook-palette', 'palette', 'terracotta', PALETTES)
export const useTextSize = () => useHtmlSetting<TextSize>('nook-text', 'text', 'm', TEXT_SIZES)
