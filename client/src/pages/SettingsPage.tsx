import type { Language, UserSettings } from '@shared/types'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError, setAccessToken } from '../api/client'
import { endpoints } from '../api/endpoints'
import { useAuth, useMe } from '../auth/AuthContext'
import { Button } from '../components/Button'
import { BellIcon, BlockIcon, ChevronIcon, EyeIcon, GlobeIcon, KeyIcon, LockIcon, LogoutIcon, MailIcon, PaletteIcon, StarIcon, TargetIcon, TrashIcon, UsersIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { IconBadge, SettingsButton, SettingsGroup, SettingsLink, SettingsToggle } from '../components/Settings'
import { Sheet } from '../components/Sheet'
import { FormError, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorsFrom } from '../lib/forms'
import { disablePush, enablePush, pushState, type PushState } from '../lib/push'

type SheetName = 'goal' | 'language' | 'email' | 'password' | 'delete' | null

const DEFAULT_REMINDER_HOUR = 20
const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`

/** Saves settings optimistically: the switch moves at once, and snaps back if the server says no. */
function useSaveSettings() {
  const { setUser } = useAuth()
  const me = useMe()
  return useMutation({
    mutationFn: endpoints.updateSettings,
    onMutate: (patch: Partial<UserSettings>) => {
      // Not the language: applying it reloads the app, which would cancel this very request
      if (!patch.language) setUser({ ...me, settings: { ...me.settings, ...patch } })
      return me
    },
    onSuccess: (updated) => setUser(updated),
    onError: (_err, _patch, previous) => previous && setUser(previous),
  })
}

/** All settings in grouped lists, like the phone's own Settings app. */
export function SettingsPage() {
  const me = useMe()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const save = useSaveSettings()
  const [sheet, setSheet] = useState<SheetName>(null)
  const close = () => setSheet(null)
  const { settings } = me

  return (
    <>
      <PageHeader title={t.settings.title} back />
      <div className="flex flex-col gap-6 px-5 pb-10">
        <Link to="/settings/appearance" viewTransition className="flex items-center gap-4 rounded-card bg-gradient-to-br from-accent to-forest p-4 text-on-accent shadow-soft active:scale-[0.99]">
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl bg-white/20"><PaletteIcon className="size-7" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-semibold">{t.settings.appearance}</span>
            <span className="block text-sm opacity-90">{t.settings.appearanceHint}</span>
          </span>
          <ChevronIcon className="size-5 shrink-0" />
        </Link>

        <SettingsGroup title={t.settings.reading}>
          <SettingsButton
            icon={<IconBadge color="#c8693f"><TargetIcon /></IconBadge>}
            label={t.settings.yearlyGoal}
            value={settings.yearlyGoal ? t.settings.goalValue(settings.yearlyGoal) : t.settings.goalOff}
            onClick={() => setSheet('goal')}
          />
          <SettingsButton icon={<IconBadge color="#3f7fbf"><GlobeIcon /></IconBadge>} label={t.settings.language} value={t.settings.languages[settings.language]} onClick={() => setSheet('language')} />
          <SettingsToggle
            icon={<IconBadge color="#8a63b8"><EyeIcon /></IconBadge>}
            label={t.settings.hideSpoilers}
            hint={t.settings.hideSpoilersHint}
            checked={settings.hideSpoilers}
            onChange={(hideSpoilers) => save.mutate({ hideSpoilers })}
          />
        </SettingsGroup>

        <NotificationsGroup />

        <SettingsGroup title={t.settings.privacy}>
          <SettingsToggle
            icon={<IconBadge color="#3d6b4f"><LockIcon /></IconBadge>}
            label={t.settings.privateProfile}
            hint={t.settings.privateProfileHint}
            checked={settings.isPrivate}
            onChange={(isPrivate) => save.mutate({ isPrivate })}
          />
          {(settings.isPrivate || me.pendingRequests > 0) && (
            <SettingsLink to="/settings/requests" icon={<IconBadge color="#c8693f"><UsersIcon /></IconBadge>} label={t.settings.requests} value={me.pendingRequests || undefined} />
          )}
          <SettingsLink to="/settings/blocked" icon={<IconBadge color="#7a6a5c"><BlockIcon /></IconBadge>} label={t.moderation.list} />
        </SettingsGroup>

        <SettingsGroup title={t.settings.account}>
          <SettingsButton icon={<IconBadge color="#3f7fbf"><MailIcon /></IconBadge>} label={t.settings.email} value={me.email} onClick={() => setSheet('email')} />
          <SettingsButton icon={<IconBadge color="#7a6a5c"><KeyIcon /></IconBadge>} label={t.settings.changePassword} onClick={() => setSheet('password')} />
          <SettingsButton
            icon={<IconBadge color="#7a6a5c"><LogoutIcon /></IconBadge>}
            label={t.profile.logout}
            onClick={async () => {
              await logout()
              navigate('/login', { replace: true })
            }}
          />
          <SettingsButton danger icon={<IconBadge color="#c0392b"><TrashIcon /></IconBadge>} label={t.profile.deleteAccount} onClick={() => setSheet('delete')} />
        </SettingsGroup>
      </div>

      {/* Mounted only while open, so each opening starts with a clean form */}
      {sheet === 'goal' && <GoalSheet onClose={close} />}
      {sheet === 'language' && <LanguageSheet onClose={close} />}
      {sheet === 'email' && <EmailSheet onClose={close} />}
      {sheet === 'password' && <PasswordSheet onClose={close} />}
      {sheet === 'delete' && <DeleteAccountSheet onClose={close} />}
    </>
  )
}

/** Push switches work per device: first this device subscribes, then the account chooses what to receive. */
function NotificationsGroup() {
  const { settings } = useMe()
  const save = useSaveSettings()
  const [state, setState] = useState<PushState | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    void pushState().then(setState)
  }, [])

  const turnOn = async () => {
    setError('')
    try {
      const next = await enablePush()
      setState(next)
      // Reminders fire at the reader's local hour, so the server needs this device's time zone
      if (next === 'on' && settings.timeZone !== deviceTimeZone()) save.mutate({ timeZone: deviceTimeZone() })
      return next === 'on'
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'push_disabled' ? t.settings.pushServerOff : errorsFrom(err).message)
      return false
    }
  }
  const on = state === 'on'
  // A toggle tapped before notifications are on asks for permission first, instead of silently doing nothing
  const toggle = (change: Parameters<typeof save.mutate>[0]) => {
    if (on) return save.mutate(change)
    void turnOn().then((ok) => ok && save.mutate(change))
  }
  const footer =
    error ||
    (state === 'ios-install' ? t.settings.pushIos : state === 'denied' ? t.settings.pushDenied : state === 'unsupported' ? t.settings.pushUnsupported : on ? t.settings.pushEnabled : undefined)

  return (
    <SettingsGroup title={t.settings.notifications} footer={footer}>
      {state === 'off' && <SettingsButton icon={<IconBadge color="#c0392b"><BellIcon /></IconBadge>} label={t.settings.pushEnable} onClick={() => void turnOn()} />}
      <SettingsToggle
        icon={<IconBadge color="#c8693f"><BellIcon /></IconBadge>}
        label={t.settings.reminders}
        hint={on && settings.reminderHour !== null ? t.settings.reminderHint : undefined}
        checked={on && settings.reminderHour !== null}
        disabled={!on && state !== 'off'}
        onChange={(enabled) => toggle({ reminderHour: enabled ? DEFAULT_REMINDER_HOUR : null, timeZone: deviceTimeZone() })}
      />
      {on && settings.reminderHour !== null && (
        <li>
          <label className="flex min-h-14 items-center gap-3 px-4 py-2">
            <span className="w-8 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t.settings.reminderHour}</span>
            <select
              value={settings.reminderHour}
              onChange={(e) => save.mutate({ reminderHour: Number(e.target.value), timeZone: deviceTimeZone() })}
              className="min-h-11 rounded-xl bg-surface-2 px-3 text-base font-semibold"
            >
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>{hourLabel(hour)}</option>
              ))}
            </select>
          </label>
        </li>
      )}
      <SettingsToggle
        icon={<IconBadge color="#3d6b4f"><UsersIcon /></IconBadge>}
        label={t.settings.friendsActivity}
        hint={t.settings.friendsActivityHint}
        checked={on && settings.notifyFriends}
        disabled={!on && state !== 'off'}
        onChange={(notifyFriends) => toggle({ notifyFriends })}
      />
      <SettingsToggle
        icon={<IconBadge color="#8a63b8"><StarIcon filled /></IconBadge>}
        label={t.settings.recommendations}
        hint={t.settings.recommendationsHint}
        checked={on && settings.notifyRecommendations}
        disabled={!on && state !== 'off'}
        onChange={(notifyRecommendations) => toggle({ notifyRecommendations })}
      />
      {on && <SettingsButton icon={<IconBadge color="#7a6a5c"><BellIcon /></IconBadge>} label={t.settings.pushOff} onClick={() => void disablePush().then(() => setState('off'))} />}
    </SettingsGroup>
  )
}

function GoalSheet({ onClose }: { onClose: () => void }) {
  const { settings } = useMe()
  const save = useSaveSettings()
  const [goal, setGoal] = useState(String(settings.yearlyGoal ?? 24))
  const submit = (yearlyGoal: number | null) => save.mutate({ yearlyGoal }, { onSuccess: onClose })
  const error = save.error ? errorsFrom(save.error) : null

  return (
    <Sheet open onClose={onClose} title={t.settings.goalTitle}>
      <form onSubmit={(e) => { e.preventDefault(); submit(Number(goal)) }} className="flex flex-col gap-4">
        <TextField
          label={t.settings.goalLabel}
          hint={t.settings.goalHint}
          type="number"
          inputMode="numeric"
          min={1}
          max={500}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          error={error?.fields.yearlyGoal}
          data-autofocus
        />
        <FormError message={error?.message} />
        <Button type="submit" disabled={!Number(goal) || save.isPending}>{t.common.save}</Button>
        {settings.yearlyGoal !== null && <Button variant="ghost" onClick={() => submit(null)}>{t.settings.goalRemove}</Button>}
      </form>
    </Sheet>
  )
}

const LANGUAGES: Language[] = ['uk', 'en']

/** Saving the language reloads the app in it (AuthProvider sees the new value). */
function LanguageSheet({ onClose }: { onClose: () => void }) {
  const { settings } = useMe()
  const save = useSaveSettings()
  return (
    <Sheet open onClose={onClose} title={t.settings.language}>
      <fieldset className="flex flex-col gap-2" disabled={save.isPending}>
        <legend className="sr-only">{t.settings.language}</legend>
        {LANGUAGES.map((language) => (
          <label key={language} lang={language} className="flex min-h-14 cursor-pointer items-center justify-between rounded-2xl bg-surface-2 px-4 has-checked:ring-2 has-checked:ring-accent">
            <span className="text-base font-semibold">{t.settings.languages[language]}</span>
            <input type="radio" name="language" checked={settings.language === language} onChange={() => save.mutate({ language })} className="size-5 accent-accent" />
          </label>
        ))}
      </fieldset>
      <FormError message={save.error ? errorsFrom(save.error).message : undefined} />
    </Sheet>
  )
}

function EmailSheet({ onClose }: { onClose: () => void }) {
  const me = useMe()
  const { setUser } = useAuth()
  const [email, setEmail] = useState(me.email)
  const [password, setPassword] = useState('')
  const change = useMutation({
    mutationFn: () => endpoints.changeEmail(email, password),
    onSuccess: (updated) => {
      setUser(updated)
      onClose()
    },
  })
  const error = change.error ? errorsFrom(change.error) : null

  return (
    <Sheet open onClose={onClose} title={t.settings.email}>
      <form onSubmit={(e) => { e.preventDefault(); change.mutate() }} className="flex flex-col gap-4">
        <TextField label={t.settings.newEmail} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error?.fields.email} data-autofocus />
        <TextField label={t.settings.confirmWithPassword} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error?.fields.password} />
        <FormError message={error?.message} />
        <Button type="submit" disabled={!password || email === me.email || change.isPending}>{change.isPending ? t.common.saving : t.common.save}</Button>
      </form>
    </Sheet>
  )
}

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { setUser } = useAuth()
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNew] = useState('')
  const change = useMutation({
    mutationFn: () => endpoints.changePassword(currentPassword, newPassword),
    onSuccess: (session) => {
      // Every old session is revoked; this device continues with the fresh one
      setAccessToken(session.accessToken)
      setUser(session.user)
      onClose()
    },
  })
  const error = change.error ? errorsFrom(change.error) : null

  return (
    <Sheet open onClose={onClose} title={t.settings.changePassword}>
      <form onSubmit={(e) => { e.preventDefault(); change.mutate() }} className="flex flex-col gap-4">
        <TextField label={t.settings.currentPassword} type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} error={error?.fields.currentPassword} data-autofocus />
        <TextField label={t.settings.newPassword} hint={t.settings.passwordHint} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNew(e.target.value)} error={error?.fields.newPassword} />
        <FormError message={error?.message} />
        <Button type="submit" disabled={!currentPassword || !newPassword || change.isPending}>{change.isPending ? t.common.saving : t.common.save}</Button>
      </form>
    </Sheet>
  )
}

/** Account deletion (App Store rule): password confirmation, then everything is gone. */
function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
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
    <Sheet open onClose={onClose} title={t.profile.deleteTitle}>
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
