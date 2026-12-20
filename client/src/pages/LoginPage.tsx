import { loginSchema } from '@shared/schemas'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { redirectTarget } from '../auth/redirect'
import { Button } from '../components/Button'
import { FormError, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorsFrom, formValues, validate, type FieldErrors } from '../lib/forms'
import { AuthLayout } from './AuthLayout'

export function LoginPage() {
  const { login, status } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  if (status === 'signedIn') return <Navigate to={redirectTarget(location.state)} replace />

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    // Same zod schema as the server: instant feedback without a round trip
    const result = validate(loginSchema, formValues(e.currentTarget))
    setErrors(result.errors ?? {})
    setMessage('')
    if (!result.data) return

    setPending(true)
    try {
      await login(result.data)
      navigate(redirectTarget(location.state), { replace: true })
    } catch (err) {
      const { fields, message } = errorsFrom(err)
      setErrors(fields)
      setMessage(message)
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthLayout title={t.auth.loginTitle}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField label={t.auth.email} name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" error={errors.email} />
        <TextField label={t.auth.password} name="password" type="password" autoComplete="current-password" error={errors.password} />
        <FormError message={message} />
        <Button type="submit" disabled={pending} className="mt-2">
          {pending ? t.auth.loggingIn : t.auth.login}
        </Button>
      </form>
      <p className="text-center text-ink-muted">
        {t.auth.noAccount}{' '}
        <Link to="/register" state={location.state} className="inline-flex min-h-11 items-center font-semibold text-accent">
          {t.auth.register}
        </Link>
      </p>
    </AuthLayout>
  )
}
