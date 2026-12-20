type Props<T extends string> = { name: string; label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }

/** Pill switcher (iOS-style). Native radios underneath: keyboard arrows + screen reader semantics for free. */
export function SegmentedControl<T extends string>({ name, label, value, options, onChange }: Props<T>) {
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-surface-2 p-1">
        {options.map(([optionValue, optionLabel]) => (
          <label
            key={optionValue}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-full px-2 text-center text-sm leading-tight font-semibold text-ink-muted transition
                       has-checked:bg-surface has-checked:text-ink has-checked:shadow-soft has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input type="radio" name={name} value={optionValue} checked={value === optionValue} onChange={() => onChange(optionValue)} className="sr-only" />
            {optionLabel}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
