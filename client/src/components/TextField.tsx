import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'

type FieldProps = { label: string; error?: string; hint?: string; className?: string }
type A11yProps = { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }

const inputClass = `w-full rounded-2xl border border-line bg-surface-2 px-4 text-base text-ink placeholder:text-ink-muted/70
  focus:border-accent focus:outline-none aria-invalid:border-accent`

/** Label + control + hint/error, wired with aria-describedby so screen readers read the message with the field. */
function Field({ label, error, hint, className = '', render }: FieldProps & { render: (a11y: A11yProps) => ReactNode }) {
  const id = useId()
  const messageId = `${id}-message`
  const message = error || hint
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold text-ink-muted">
        {label}
      </label>
      {render({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': message ? messageId : undefined })}
      {message && (
        <p id={messageId} className={`text-sm ${error ? 'text-accent' : 'text-ink-muted'}`}>
          {message}
        </p>
      )}
    </div>
  )
}

// text-base (16px) everywhere: smaller fonts make iOS Safari zoom into the field on focus
export function TextField({ label, error, hint, className, ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  return <Field {...{ label, error, hint, className }} render={(a11y) => <input className={`${inputClass} min-h-12`} {...a11y} {...rest} />} />
}

export function TextArea({ label, error, hint, className, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field {...{ label, error, hint, className }} render={(a11y) => <textarea rows={4} className={`${inputClass} resize-none py-3 leading-relaxed`} {...a11y} {...rest} />} />
  )
}

/** Error that isn't about a single field (wrong password, server down). role=alert announces it. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-2xl bg-accent-soft px-4 py-3 text-sm font-semibold text-accent">
      {message}
    </p>
  )
}
