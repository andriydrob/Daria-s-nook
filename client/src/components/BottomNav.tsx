import { NavLink } from 'react-router'
import { t } from '../i18n/uk'
import { BooksIcon, HomeIcon, SearchIcon, UserIcon } from './icons'

const tabs = [
  { to: '/', label: t.nav.home, Icon: HomeIcon },
  { to: '/search', label: t.nav.search, Icon: SearchIcon },
  { to: '/shelves', label: t.nav.shelves, Icon: BooksIcon },
  { to: '/profile', label: t.nav.profile, Icon: UserIcon },
]

/** iOS-style tab bar. NavLink sets aria-current="page" on the active tab automatically. */
export function BottomNav() {
  return (
    <nav
      aria-label={t.nav.label}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md
                 md:inset-x-auto md:top-0 md:left-0 md:w-24 md:border-t-0 md:border-r md:pt-[env(safe-area-inset-top)]"
    >
      <ul className="mx-auto flex max-w-lg md:mt-6 md:flex-col md:gap-2">
        {tabs.map(({ to, label, Icon }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={to === '/'}
              viewTransition
              className="group flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold text-ink-muted
                         aria-[current=page]:text-accent"
            >
              {/* Pill behind the active icon, like native Material 3 / iOS 18 tab bars */}
              <span className="flex h-7 w-14 items-center justify-center rounded-full transition-colors group-aria-[current=page]:bg-accent-soft">
                <Icon />
              </span>
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
