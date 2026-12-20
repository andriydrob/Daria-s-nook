import type { LoginInput, RegisterInput } from '@shared/schemas'
import type { AuthResponse, Me } from '@shared/types'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, refreshSession, setAccessToken, subscribeToSession } from '../api/client'
import { API_CACHE } from '../lib/offline'
import { AuthContext, type AuthState } from './AuthContext'

// Public profile info only (no tokens): lets the app open signed-in while offline
const USER_KEY = 'nook-user'
const saveUser = (user: Me | null) =>
  user ? localStorage.setItem(USER_KEY, JSON.stringify(user)) : localStorage.removeItem(USER_KEY)
const savedUser = (): Me | null => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as Me | null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUserState] = useState<Me | null>(null)
  const [status, setStatus] = useState<AuthState['status']>('loading')

  const setUser = useCallback((next: Me | null) => {
    setUserState(next)
    setStatus(next ? 'signedIn' : 'signedOut')
    saveUser(next)
  }, [])

  const clearLocalData = useCallback(() => {
    setAccessToken(null)
    setUser(null)
    queryClient.clear()
    // Cached API responses belong to this user: remove them on shared devices
    void caches?.delete(API_CACHE)
  }, [queryClient, setUser])

  // On start: the refresh cookie (if any) gives us a fresh access token and the user
  useEffect(() => {
    subscribeToSession((next) => (next ? setUser(next) : clearLocalData()))
    refreshSession()
      .then((session) => setUser(session?.user ?? null))
      .catch(() => {
        // Network error = offline. Keep the last known user; the service worker serves cached data.
        const cached = savedUser()
        setUserState(cached)
        setStatus(cached ? 'signedIn' : 'signedOut')
      })
  }, [setUser, clearLocalData])

  const value = useMemo<AuthState>(() => {
    const startSession = (data: AuthResponse) => {
      setAccessToken(data.accessToken)
      queryClient.clear() // nothing from a previous user may leak into this session
      setUser(data.user)
    }
    return {
      user,
      status,
      setUser,
      login: async (input: LoginInput) => startSession(await api<AuthResponse>('/auth/login', { method: 'POST', body: input })),
      register: async (input: RegisterInput) => startSession(await api<AuthResponse>('/auth/register', { method: 'POST', body: input })),
      logout: async () => {
        await api('/auth/logout', { method: 'POST' }).catch((err: unknown) => {
          if (!(err instanceof ApiError)) throw err // offline logout still clears the device
        })
        clearLocalData()
      },
      clearLocalData,
    }
  }, [user, status, setUser, clearLocalData, queryClient])

  return <AuthContext value={value}>{children}</AuthContext>
}
