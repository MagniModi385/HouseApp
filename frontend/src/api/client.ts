import { useAuthStore, type User } from '../store/authStore'

export interface ApiErrorBody {
  error_code: string
  message: string
  details?: unknown
}

export class ApiError extends Error {
  status: number
  error_code: string
  details?: unknown

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.name = 'ApiError'
    this.status = status
    this.error_code = body.error_code
    this.details = body.details
  }
}

export interface TokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  user: User
}

const API_BASE = '/api/v1'
const SESSION_ERRORS = ['TOKEN_EXPIRED', 'TOKEN_INVALID', 'NOT_AUTHENTICATED']

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = useAuthStore.getState().accessToken
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body && !(init.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    })
  } catch {
    throw new ApiError(0, {
      error_code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
    })
  }

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
  }

  if (!response.ok) {
    const err = (body ?? {}) as Partial<ApiErrorBody>
    throw new ApiError(response.status, {
      error_code: err.error_code ?? 'HTTP_ERROR',
      message: err.message ?? `Request failed (${response.status})`,
      details: err.details,
    })
  }

  return body as T
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let refreshing: Promise<boolean> | null = null

async function doRefresh(attempt = 0): Promise<boolean> {
  try {
    const data = await request<TokenResponse>('/auth/refresh', { method: 'POST' })
    useAuthStore.getState().setSession(data.access_token, data.user)
    return true
  } catch (error) {
    // Two windows refreshing at once: the other one won; try again with the new cookie.
    if (error instanceof ApiError && error.error_code === 'REFRESH_RACE' && attempt < 2) {
      await sleep(400)
      return doRefresh(attempt + 1)
    }
    useAuthStore.getState().clear()
    return false
  }
}

/** Swap the refresh cookie for a new access token. One call at a time per window. */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null
    })
  }
  return refreshing
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await request<T>(path, init)
  } catch (error) {
    const expired =
      error instanceof ApiError &&
      error.status === 401 &&
      SESSION_ERRORS.includes(error.error_code) &&
      !path.startsWith('/auth/')
    if (!expired) throw error
    // Silent refresh on one 401, then try the request again once.
    if (await refreshSession()) {
      return request<T>(path, init)
    }
    throw error
  }
}

export function jsonBody(data: unknown): RequestInit {
  return { body: JSON.stringify(data) }
}
