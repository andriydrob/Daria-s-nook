import type { ReactNode } from 'react'

/** A wooden shelf: children (book covers) stand on a plank with depth and a soft shadow. */
export function Shelf({ children, label }: { children?: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className="relative">
      <div className="flex items-end gap-3 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">{children}</div>
      {/* Plank: top face (lighter) + front edge (darker) + shadow on the wall */}
      <div aria-hidden="true" className="relative mx-1">
        <div className="h-2.5 rounded-t-sm bg-gradient-to-b from-wood to-wood-dark/90" />
        <div className="h-3 rounded-b-md bg-wood-dark shadow-[0_8px_14px_-6px_rgb(var(--c-shadow)/0.5)]" />
      </div>
    </section>
  )
}
