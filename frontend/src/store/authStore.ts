import { create } from 'zustand'

export interface User {
  id: string
  email: string
  name: string
  is_admin: boolean
}

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut'

interface AuthState {
  status: AuthStatus
  // The access token lives in memory only; the refresh cookie is httpOnly.
  accessToken: string | null
  user: User | null
  setSession: (accessToken: string, user: User) => void
  clear: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'loading',
  accessToken: null,
  user: null,
  setSession: (accessToken, user) => set({ status: 'signedIn', accessToken, user }),
  clear: () => set({ status: 'signedOut', accessToken: null, user: null }),
}))
