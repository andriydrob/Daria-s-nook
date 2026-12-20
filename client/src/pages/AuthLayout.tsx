import type { ReactNode } from 'react'
import { t } from '../i18n/uk'

/** Shared frame for login/register: the lamp-and-book icon, a warm greeting, the form. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      <div className="flex flex-col items-center gap-4 text-center">
        <img src="/icon.svg" alt="" className="size-24 rounded-[1.6rem] shadow-soft" />
        <div>
          <p className="font-serif text-lg text-ink-muted">{t.appName}</p>
          <h1 className="text-3xl font-semibold">{title}</h1>
          <p className="mt-2 text-ink-muted">{t.auth.welcome}</p>
        </div>
      </div>
      {children}
    </main>
  )
}
