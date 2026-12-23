import { t } from '../i18n/uk'
import { CheckIcon, ClockIcon, DoubleCheckIcon } from './icons'

type Props = { status: keyof typeof t.chat.status; className?: string }

const icons = { sending: ClockIcon, sent: CheckIcon, read: DoubleCheckIcon, failed: CheckIcon }

/** Like Telegram: a clock, one tick = sent, two = read, one red = not sent. */
export function MessageStatus({ status, className = '' }: Props) {
  const Icon = icons[status]
  return (
    <span role="img" aria-label={t.chat.status[status]} className={`${status === 'failed' ? 'text-red-600 dark:text-red-400' : ''} ${className}`}>
      <Icon className="inline size-4" strokeWidth={2.4} />
    </span>
  )
}
