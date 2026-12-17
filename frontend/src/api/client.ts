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

const API_BASE = '/api/v1'

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body && !(init.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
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
