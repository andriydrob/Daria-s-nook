import type { z } from 'zod'
import { ApiError } from '../api/client'
import { t, translateMessage } from '../i18n/uk'

export type FieldErrors = Record<string, string>

/** Validates form values with a shared zod schema: either clean data or one message per field. */
export function validate<S extends z.ZodType>(schema: S, values: unknown): { data: z.output<S>; errors: null } | { data: null; errors: FieldErrors } {
  const result = schema.safeParse(values)
  if (result.success) return { data: result.data, errors: null }
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) errors[String(issue.path[0] ?? '_')] ??= translateMessage(issue.message)
  return { data: null, errors }
}

/** Server error → field errors (409 "email taken") + a general message for everything else. */
export function errorsFrom(err: unknown): { fields: FieldErrors; message: string } {
  if (err instanceof ApiError) return { fields: err.fields, message: Object.keys(err.fields).length ? '' : err.message }
  return { fields: {}, message: t.common.genericError }
}

/** The server's own message (e.g. "У книзі лише 200 сторінок"), even when it also flagged a field. */
export const errorMessage = (err: unknown) => (err instanceof ApiError ? err.message : t.common.genericError)

export const formValues = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>
