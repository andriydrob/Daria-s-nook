import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { SegmentedControl } from '../components/SegmentedControl'
import { t } from '../i18n/uk'
import { PALETTES, TEXT_SIZES, usePalette, useTextSize } from '../theme/appearance'
import { useTheme, type ThemePreference } from '../theme/useTheme'

const themeOptions = Object.entries(t.profile.themeOptions) as [ThemePreference, string][]
const textOptions = TEXT_SIZES.map((size) => [size, t.settings.textSizes[size]] as const)

// Swatch colours for the picker itself: [accent, second colour], light theme values from index.css
const SWATCHES: Record<(typeof PALETTES)[number], [string, string]> = {
  terracotta: ['#b0502d', '#2f5d4a'],
  forest: ['#2f6a50', '#8a4f2a'],
  lavender: ['#6b4fa0', '#3f6e74'],
  sea: ['#22608f', '#2f5d4a'],
  berry: ['#a23a5a', '#2f5d4a'],
}

/** Theme, colour palette and text size. All of it is stored on this device and applies instantly. */
export function AppearancePage() {
  const { preference, setPreference } = useTheme()
  const [palette, setPalette] = usePalette()
  const [textSize, setTextSize] = useTextSize()

  return (
    <>
      <PageHeader title={t.settings.appearance} back />
      <div className="flex flex-col gap-6 px-5 pb-10">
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
          <div className="grid grid-cols-5 gap-2">
            {PALETTES.map((p) => (
              <label key={p} className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl p-2 text-center text-xs font-semibold has-checked:bg-surface has-checked:shadow-soft has-focus-visible:outline-2 has-focus-visible:outline-accent">
                <input type="radio" name="palette" value={p} checked={palette === p} onChange={() => setPalette(p)} className="peer sr-only" />
                <span aria-hidden="true" className="relative size-11 overflow-hidden rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-bg peer-checked:ring-ink">
                  <span className="absolute inset-0" style={{ background: SWATCHES[p][0] }} />
                  <span className="absolute inset-y-0 right-0 w-1/2" style={{ background: SWATCHES[p][1] }} />
                </span>
                {t.settings.palettes[p]}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <p aria-hidden="true" className="mb-2 text-sm font-semibold text-ink-muted">{t.settings.textSize}</p>
          <SegmentedControl name="text" label={t.settings.textSize} value={textSize} options={textOptions} onChange={setTextSize} />
        </div>
      </div>
    </>
  )
}
