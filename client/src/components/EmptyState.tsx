import type { ReactNode } from 'react'

type Props = { title: string; text?: string; illustration?: ReactNode; action?: ReactNode }

export function EmptyState({ title, text, illustration, action }: Props) {
  return (
    <div className="flex flex-col items-center gap-3 px-8 py-12 text-center">
      {illustration}
      <h2 className="text-xl font-semibold">{title}</h2>
      {text && <p className="max-w-xs text-ink-muted">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
