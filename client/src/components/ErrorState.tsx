import { ApiError } from '../api/client'
import { t } from '../i18n/uk'
import { Button } from './Button'
import { EmptyState } from './EmptyState'

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : undefined
  const notFound = error instanceof ApiError && error.status === 404
  return (
    <EmptyState
      title={notFound ? (message ?? t.notFound.title) : t.common.errorTitle}
      text={notFound ? undefined : message}
      action={onRetry && !notFound && <Button variant="secondary" onClick={onRetry}>{t.common.retry}</Button>}
    />
  )
}
