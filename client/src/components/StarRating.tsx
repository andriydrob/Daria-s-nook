import { StarIcon } from './icons'

const STARS = [1, 2, 3, 4, 5]
const starWord = (n: number) => (n === 1 ? 'зірка' : n < 5 ? 'зірки' : 'зірок')

/** Read-only stars. The label carries the value for screen readers; the icons are decorative. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span role="img" aria-label={`Оцінка ${value} з 5`} className="inline-flex text-accent">
      {STARS.map((n) => (
        <StarIcon key={n} width={size} height={size} filled={n <= Math.round(value)} className={n <= Math.round(value) ? '' : 'text-line'} />
      ))}
    </span>
  )
}

/** Star input as a native radio group: arrow keys and screen readers work without extra code. */
export function StarRatingInput({ value, onChange, label }: { value: number | null; onChange: (v: number) => void; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-ink-muted">{label}</legend>
      <div className="flex">
        {STARS.map((n) => (
          <label key={n} className="flex size-12 cursor-pointer items-center justify-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-accent">
            <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
            <span className="sr-only">{`${n} ${starWord(n)}`}</span>
            <StarIcon width={32} height={32} filled={value !== null && n <= value} className={`transition-transform active:scale-90 ${value !== null && n <= value ? 'text-accent' : 'text-line'}`} />
          </label>
        ))}
      </div>
    </fieldset>
  )
}
