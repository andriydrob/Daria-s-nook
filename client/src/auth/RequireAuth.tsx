import { t } from '../i18n/uk'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthContext'

/** Route guard: signed-out users go to /login and come back to the page they wanted afterwards. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <Splash />
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}

export function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label={t.common.loading}>
      <img src="/icon.svg" alt="" className="size-24 animate-pulse rounded-[1.5rem] shadow-soft motion-reduce:animate-none" />
    </div>
  )
}
