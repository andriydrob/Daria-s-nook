import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { z } from 'zod'
import type { ApiErrorBody } from '../shared/types.js'

/** Thrown anywhere in a request; the app's onError turns it into a JSON response with this status. */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message)
  }
}

/** Parses the JSON body with a zod schema, or throws a 400 with per-field messages. */
export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const json: unknown = await c.req.json().catch(() => undefined)
  const result = schema.safeParse(json)
  if (result.success) return result.data

  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_'
    fields[key] ??= issue.message // keep the first message per field
  }
  throw new ApiError(400, 'validation_error', 'Перевір, будь ласка, введені дані', fields)
}

export function errorResponse(c: Context, err: Error) {
  if (err instanceof ApiError) {
    const body: ApiErrorBody = { error: { code: err.code, message: err.message, fields: err.fields } }
    return c.json(body, err.status)
  }
  // Unknown error: log details on the server, return nothing internal to the client
  console.error(err)
  const body: ApiErrorBody = { error: { code: 'internal_error', message: 'Щось пішло не так. Спробуй ще раз трохи згодом' } }
  return c.json(body, 500)
}
