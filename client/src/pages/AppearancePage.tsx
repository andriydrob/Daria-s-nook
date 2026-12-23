import type { CSSProperties } from 'react'
import { PALETTES, TEXT_SIZES } from '@shared/schemas'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { SegmentedControl } from '../components/SegmentedControl'
import { t } from '../i18n/uk'
import { DEFAULT_HUES, HUE_KEYS, saveAppearance, useCustomHues, usePalette, useTextSize } from '../theme/appearance'
import { useTheme, type ThemePreference } from '../theme/useTheme'

const themeOptions = Object.entries(t.profile.themeOptions) as [ThemePreference, string][]
const textOptions = TEXT_SIZES.map((size) => [size, t.settings.textSizes[size]] as const)

// Swatch colours for the picker itself: [accent, second colour], light theme values from index.css
const SWATCHES: Record<Exclude<(typeof PALETTES)[number], 'custom'>, [string, string]> = {
  terracotta: ['#b0502d', '#2f5d4a'],
  forest: ['#2f6a50', '#8a4f2a'],
  lavender: ['#6b4fa0', '#3f6e74'],
  sea: ['#22608f', '#2f5d4a'],
  berry: ['#a23a5a', '#2f5d4a'],
}

/** Theme, colour palette and text size. Applies instantly on this device; the account keeps a copy. */
export function AppearancePage() {
  const { preference, setPreference } = useTheme()
  const [palette, setPalette] = usePalette()
  const [textSize, setTextSize] = useTextSize()
  const [hues, setHues] = useCustomHues(palette)

  return (
    <>
      <PageHeader title={t.settings.appearance} back />
      {/* Change events bubble: every control below also saves the look to the account */}
      <div onChange={saveAppearance} className="flex flex-col gap-6 px-5 pb-10">
        <section className="rounded-card bg-surface p-5 shadow-soft" aria-hidden="true">
          <p className="font-serif text-lg leading-relaxed">{t.settings.preview}</p>
          <div className="mt-4 flex gap-2">
            <Button tabIndex={-1} className="flex-1">{t.settings.previewButton}</Button>
            <span className="flex flex-1 items-center justify-center rounded-full bg-forest-soft font-semibold text-forest">{t.shelf.status.read}</span>
          </div>
        </section>

        <div>
          <p aria-hidden="true" className="mb-2 text-sm font-semibold text-ink-muted">{t.settings.theme}</p>
          <SegmentedControl name="theme" label={t.settings.theme} value={preference} options={themeOptions} onChange={setPreference} />
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-ink-muted">{t.settings.palette}</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {PALETTES.map((p) => (
              <label key={p} className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl p-2 text-center text-xs font-semibold has-checked:bg-surface has-checked:shadow-soft has-focus-visible:outline-2 has-focus-visible:outline-accent">
                <input type="radio" name="palette" value={p} checked={palette === p} onChange={() => setPalette(p)} className="peer sr-only" />
                <span aria-hidden="true" className="relative size-11 overflow-hidden rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-bg peer-checked:ring-ink">
                  {p === 'custom' ? (
                    <span className="absolute inset-0 bg-[conic-gradient(oklch(0.65_0.15_0),oklch(0.65_0.15_120),oklch(0.65_0.15_240),oklch(0.65_0.15_360))]" />
                  ) : (
                    <>
                      <span className="absolute inset-0" style={{ background: SWATCHES[p][0] }} />
                      <span className="absolute inset-y-0 right-0 w-1/2" style={{ background: SWATCHES[p][1] }} />
                    </>
                  )}
                </span>
                {t.settings.palettes[p]}
              </label>
            ))}
          </div>
        </fieldset>

        {palette === 'custom' && (
          <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-soft">
            <div>
              <h2 className="font-semibold">{t.settings.customTitle}</h2>
              <p className="text-sm text-ink-muted">{t.settings.customHint}</p>
            </div>
            {HUE_KEYS.map((key) => (
              <label key={key} className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{t.settings.hues[key]}</span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={hues[key]}
                  onChange={(e) => setHues((h) => ({ ...h, [key]: Number(e.target.value) }))}
                  // The thumb shows the colour it picks
                  style={{ '--thumb': `oklch(0.65 0.15 ${hues[key]})` } as CSSProperties}
                  className="nook-hue w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>
            ))}
            <Button variant="ghost" onClick={() => { setHues(DEFAULT_HUES); saveAppearance() }}>{t.settings.resetColors}</Button>
          </section>
        )}

        <div>
          <p aria-hidden="true" className="mb-2 text-sm font-semibold text-ink-muted">{t.settings.textSize}</p>
          <SegmentedControl name="text" label={t.settings.textSize} value={textSize} options={textOptions} onChange={setTextSize} />
        </div>
      </div>
    </>
  )
}
