import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { endpoints } from '../api/endpoints'
import { useAuth, useMe } from '../auth/AuthContext'
import { Button } from '../components/Button'
import { buttonClass } from '../components/buttonStyles'
import { PageHeader } from '../components/PageHeader'
import { SegmentedControl } from '../components/SegmentedControl'
import { Sheet } from '../components/Sheet'
import { FormError, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorsFrom } from '../lib/forms'
import { useTheme, type ThemePreference } from '../theme/useTheme'
import { ProfileView } from './ProfileView'

const themeOptions = Object.entries(t.profile.themeOptions) as [ThemePreference, string][]

/** Account deletion (App Store rule): password confirmation, then everything is gone. */
function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { clearLocalData } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const remove = useMutation({
    mutationFn: () => endpoints.deleteMe(password),
    onSuccess: () => {
      clearLocalData()
      navigate('/login', { replace: true })
    },
  })
  const error = remove.error ? errorsFrom(remove.error) : null

  return (
    <Sheet open={open} onClose={onClose} title={t.profile.deleteTitle}>
      <form onSubmit={(e) => { e.preventDefault(); remove.mutate() }} className="flex flex-col gap-4">
        <p className="leading-relaxed text-ink-muted">{t.profile.deleteText}</p>
        <TextField label={t.profile.deletePassword} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error?.fields.password} />
        <FormError message={error?.message} />
        <Button type="submit" disabled={!password || remove.isPending}>{t.profile.deleteConfirm}</Button>
        <Button variant="ghost" onClick={onClose}>{t.common.cancel}</Button>
      </form>
    </Sheet>
  )
}

export function ProfilePage() {
  const me = useMe()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const { preference, setPreference } = useTheme()
  const [deleting, setDeleting] = useState(false)

  return (
    <>
      <PageHeader title={t.profile.title} />
      <ProfileView username={me.username} action={() => <Link to="/profile/edit" viewTransition className={buttonClass('secondary')}>{t.profile.edit}</Link>} />

      <section aria-labelledby="settings" className="mx-5 mb-10 flex flex-col gap-4 rounded-card bg-surface p-5 shadow-soft">
        <h2 id="settings" className="text-lg font-semibold">{t.profile.settings}</h2>
        <div>
          <p aria-hidden="true" className="mb-2 text-sm font-semibold text-ink-muted">{t.profile.theme}</p>
          <SegmentedControl name="theme" label={t.profile.theme} value={preference} options={themeOptions} onChange={setPreference} />
        </div>
        <Button variant="secondary" onClick={async () => { await logout(); navigate('/login', { replace: true }) }}>{t.profile.logout}</Button>
        <Button variant="ghost" onClick={() => setDeleting(true)}>{t.profile.deleteAccount}</Button>
      </section>
      {deleting && <DeleteAccountSheet open={deleting} onClose={() => setDeleting(false)} />}
    </>
  )
}
