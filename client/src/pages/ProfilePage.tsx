import { Link } from 'react-router'
import { useMe } from '../auth/AuthContext'
import { buttonClass } from '../components/buttonStyles'
import { GearIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { t } from '../i18n/uk'
import { ProfileView } from './ProfileView'

export function ProfilePage() {
  const me = useMe()
  return (
    <>
      <PageHeader
        title={t.profile.title}
        action={
          <Link to="/settings" viewTransition aria-label={t.settings.open} className="flex size-11 items-center justify-center rounded-full text-ink active:bg-surface-2">
            <GearIcon />
          </Link>
        }
      />
      <ProfileView username={me.username} action={() => <Link to="/profile/edit" viewTransition className={buttonClass('secondary')}>{t.profile.edit}</Link>} />
    </>
  )
}
