import type { LoginInput, RegisterInput } from '@shared/schemas'
import type { Me } from '@shared/types'
import { createContext, use } from 'react'

export type AuthState = {
  user: Me | null
  status: 'loading' | 'signedIn' | 'signedOut'
  login: (input: LoginInput) => Promise<void>
  register: (input: RegisterInput) => Promise<void>
  logout: () => Promise<void>
  /** Forget the session on this device without calling the server (e.g. after account deletion). */
  clearLocalData: () => void
  setUser: (user: Me | null) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = use(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}

/** For screens that only render for a signed-in user (inside <RequireAuth>). */
export function useMe() {
  const { user } = useAuth()
  if (!user) throw new Error('useMe used outside <RequireAuth>')
  return user
}
