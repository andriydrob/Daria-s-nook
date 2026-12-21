import type { ApiErrorBody, AuthResponse, Me } from '@shared/types'
import { t, translateMessage } from '../i18n/uk'

/** Error thrown for any failed request. `status` 0 = no connection. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: Record<string, string>

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    // The server speaks Ukrainian; in English mode its messages are mapped to English here, once
    super(translateMessage(message))
    this.status = status
    this.code = code
    this.fields = Object.fromEntries(Object.entries(fields).map(([field, text]) => [field, translateMessage(text)]))
  }
}

// Access token lives only in memory (not localStorage), so an XSS script can't read it from storage.
// After a reload it's gone and we get a new one from the httpOnly refresh cookie.
let accessToken: string | null = null
let onSessionChange: (user: Me | null) => void = () => {}

export const setAccessToken = (token: string | null) => {
  accessToken = token
}
/** AuthProvider subscribes here to learn about refreshed users and expired sessions. */
export const subscribeToSession = (listener: (user: Me | null) => void) => {
  onSessionChange = listener
}

let refreshing: Promise<AuthResponse | null> | null = null

async function doRefresh(): Promise<AuthResponse | null> {
  const res = await fetch('/api/auth/refresh', { method: 'POST' })
  if (res.status === 401) return null // the session is really over
  // A server hiccup (500, 502 while Vercel wakes up) is not a logout: treat it like being offline
  if (!res.ok) throw new ApiError(res.status, 'refresh_failed', t.common.serverDown)
  return (await res.json()) as AuthResponse
}

/**
 * Gets a new access token using the refresh cookie.
 * Single-flight: parallel 401s share one refresh request. Across tabs, a Web Lock makes refreshes take turns,
 * so a second tab sends the *new* cookie instead of replaying the old one (which the server treats as theft).
 * Throws on network errors, returns null when the session is over.
 */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshing ??= (navigator.locks ? navigator.locks.request('nook-refresh', doRefresh) : doRefresh())
    .then((data) => {
      accessToken = data?.accessToken ?? null
      return data
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal }

async function send(path: string, { method = 'GET', body, signal }: Options) {
  const headers: Record<string, string> = {}
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  try {
    return await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'network', t.common.networkError)
  }
}

/** Typed JSON request to our API. On 401 it refreshes the access token once and retries. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  let res = await send(path, options)

  // Login/register/refresh answer 401 for wrong credentials, not for an expired token: never retry those
  if (res.status === 401 && !/^\/auth\/(login|register|refresh)/.test(path)) {
    // Offline or a server error throws here and keeps the reader signed in; only "session over" (null) logs out
    const session = await refreshSession().catch((err: unknown) => {
      throw err instanceof ApiError ? err : new ApiError(0, 'network', t.common.networkError)
    })
    if (session) {
      onSessionChange(session.user)
      res = await send(path, options)
    } else {
      onSessionChange(null) // refresh cookie expired or revoked: back to the login screen
    }
  }

  if (res.status === 204) return undefined as T
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const error = (data as ApiErrorBody | null)?.error
    throw new ApiError(res.status, error?.code ?? 'unknown', error?.message ?? t.common.genericError, error?.fields)
  }
  return data as T
}
