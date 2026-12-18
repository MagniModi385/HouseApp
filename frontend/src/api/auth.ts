import { apiFetch, jsonBody, type TokenResponse } from './client'
import { useAuthStore } from '../store/authStore'

function remember(data: TokenResponse): void {
  useAuthStore.getState().setSession(data.access_token, data.user)
}

export async function register(email: string, password: string, name: string): Promise<void> {
  remember(
    await apiFetch<TokenResponse>('/auth/register', {
      method: 'POST',
      ...jsonBody({ email, password, name }),
    }),
  )
}

export async function login(email: string, password: string): Promise<void> {
  remember(
    await apiFetch<TokenResponse>('/auth/login', {
      method: 'POST',
      ...jsonBody({ email, password }),
    }),
  )
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<void>('/auth/logout', { method: 'POST' })
  } finally {
    useAuthStore.getState().clear()
  }
}
