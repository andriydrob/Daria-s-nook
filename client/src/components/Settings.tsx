import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronIcon } from './icons'

/** Coloured square behind a row's icon, like iOS Settings. Colours are fixed: they label the group, not the theme. */
export function IconBadge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-white [&_svg]:size-5" style={{ background: color }}>
      {children}
    </span>
  )
}

export function SettingsGroup({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-4 text-sm font-semibold tracking-wide text-ink-muted uppercase">{title}</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-soft">{children}</ul>
      {footer && <p className="px-4 text-sm text-ink-muted">{footer}</p>}
    </section>
  )
}

type RowContent = { icon: ReactNode; label: string; value?: ReactNode }

const rowClass = 'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-surface-2'

function Content({ icon, label, value, chevron }: RowContent & { chevron?: boolean }) {
  return (
    <>
      {icon}
      <span className="min-w-0 flex-1 text-base">{label}</span>
      {value !== undefined && <span className="max-w-[45%] truncate text-sm text-ink-muted">{value}</span>}
      {chevron && <ChevronIcon className="size-5 shrink-0 text-ink-muted" />}
    </>
  )
}

/** A row that opens another screen. */
export function SettingsLink({ to, ...content }: RowContent & { to: string }) {
  return (
    <li>
      <Link to={to} viewTransition className={rowClass}>
        <Content {...content} chevron />
      </Link>
    </li>
  )
}

/** A row that does something right here (opens a sheet, logs out). */
export function SettingsButton({ onClick, danger, ...content }: RowContent & { onClick: () => void; danger?: boolean }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={`${rowClass} ${danger ? 'text-accent' : ''}`}>
        <Content {...content} chevron={!danger} />
      </button>
    </li>
  )
}

/** On/off row. A native checkbox with role="switch": screen readers announce "on/off", Space toggles it. */
export function SettingsToggle({ checked, onChange, disabled, hint, ...content }: RowContent & { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  return (
    <li>
      <label className={`${rowClass} cursor-pointer has-disabled:opacity-60`}>
        {content.icon}
        <span className="min-w-0 flex-1">
          <span className="block text-base">{content.label}</span>
          {hint && <span className="block text-sm text-ink-muted">{hint}</span>}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition-colors
                     before:absolute before:top-0.5 before:left-0.5 before:size-6 before:rounded-full before:bg-white before:shadow before:transition-transform
                     checked:bg-forest checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
      </label>
    </li>
  )
}
