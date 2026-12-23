import { useQuery } from '@tanstack/react-query'
import { useState, type ComponentType, type SVGProps } from 'react'
import { NavLink } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { t } from '../i18n/uk'
import { AddBookSheet } from './AddBookSheet'
import { BooksIcon, HomeIcon, MailIcon, PlusIcon, UserIcon } from './icons'

type TabProps = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; unread?: number }

const left: TabProps[] = [
  { to: '/', label: t.nav.home, Icon: HomeIcon },
  { to: '/messages', label: t.nav.messages, Icon: MailIcon },
]
const right: TabProps[] = [
  { to: '/shelves', label: t.nav.shelves, Icon: BooksIcon },
  { to: '/profile', label: t.nav.profile, Icon: UserIcon },
]

function Tab({ to, label, Icon, unread = 0 }: TabProps) {
  return (
    <li className="flex-1">
      <NavLink
        to={to}
        end={to === '/'}
        aria-label={unread ? `${label}: ${t.chat.unread(unread)}` : undefined}
        viewTransition
        className="group flex min-h-16 items-center justify-center px-1 text-[0.7rem] font-semibold text-ink-muted aria-[current=page]:text-accent"
      >
        {/* A big pill around both icon and label (like iOS 26 / Material 3): easy to spot and a large target to hit */}
        <span
          className="flex w-full max-w-20 flex-col items-center gap-0.5 rounded-2xl py-1.5 transition-[background-color,transform] duration-200
                     group-active:scale-90 group-active:bg-surface-2 group-aria-[current=page]:bg-accent-soft"
        >
          <span className="relative">
            <Icon />
            {unread > 0 && <span aria-hidden="true" className="absolute -top-1.5 left-3.5 min-w-4.5 rounded-full bg-accent px-1 text-center text-[0.65rem] leading-4.5 font-bold text-on-accent">{unread}</span>}
          </span>
          {label}
        </span>
      </NavLink>
    </li>
  )
}

/** Tab bar with a raised "+" in the middle that opens "add a book". NavLink sets aria-current="page" itself. */
export function BottomNav() {
  const [adding, setAdding] = useState(false)
  const chats = useQuery({ queryKey: keys.conversations, queryFn: endpoints.conversations, refetchInterval: 60_000 })
  const unread = chats.data?.filter((c) => c.unread).length
  return (
    <nav
      aria-label={t.nav.label}
      style={{ viewTransitionName: 'tab-bar' }}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md
                 md:inset-x-auto md:top-0 md:left-0 md:w-24 md:border-t-0 md:border-r md:pt-[env(safe-area-inset-top)]"
    >
      <ul className="mx-auto flex max-w-lg items-center md:mt-6 md:flex-col md:gap-2">
        {left.map((tab) => <Tab key={tab.to} {...tab} unread={tab.to === '/messages' ? unread : undefined} />)}
        <li className="flex flex-1 justify-center md:order-last md:mt-4">
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-label={t.nav.add}
            aria-haspopup="dialog"
            className="flex size-14 items-center justify-center rounded-full bg-accent text-white shadow-soft transition-transform active:scale-90"
          >
            <PlusIcon strokeWidth={2.4} />
          </button>
        </li>
        {right.map((tab) => <Tab key={tab.to} {...tab} />)}
      </ul>
      <AddBookSheet open={adding} onClose={() => setAdding(false)} />
    </nav>
  )
}
