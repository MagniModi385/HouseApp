import { vi } from 'vitest'

export interface Call {
  method: string
  path: string
  body: unknown
  auth: string | null
}

export interface MockResult {
  status?: number
  body?: unknown
}

export type Handler = (call: Call) => MockResult

/** Replace fetch with a table of handlers keyed by "METHOD /path" (no /api/v1 prefix). */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: Call[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace('/api/v1', '')
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = new Headers(init?.headers)
    const call: Call = {
      method,
      path,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: headers.get('Authorization'),
    }
    calls.push(call)
    const handler = handlers[`${method} ${path}`]
    const result: MockResult = handler
      ? handler(call)
      : { status: 404, body: { error_code: 'HTTP_ERROR', message: 'not mocked' } }
    const status = result.status ?? 200
    return new Response(status === 204 ? null : JSON.stringify(result.body === undefined ? {} : result.body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls, fetchMock }
}

export const user = { id: 'u1', email: 'alice@example.com', name: 'Alice', is_admin: false }

export const tokenResponse = (accessToken = 'token-1', who = user) => ({
  access_token: accessToken,
  token_type: 'bearer',
  expires_in: 900,
  user: who,
})

export const project = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Our house',
  storeys: 1,
  region_code: 'IN',
  currency: 'INR',
  display_units: 'imperial',
  surface_condition: 'painted_good',
  contingency_pct: 5,
  tax_pct_material: 18,
  tax_pct_labour: 18,
  scaffolding_mode: 'none',
  scaffolding_rate_minor: 0,
  version: 1,
  created_at: '2026-12-18T10:00:00Z',
  updated_at: '2026-12-18T10:00:00Z',
  ...overrides,
})

export const image = (overrides: Record<string, unknown> = {}) => ({
  id: 'i1',
  project_id: 'p1',
  side: 'front',
  filename: 'house.jpg',
  status: 'accepted',
  width: 1200,
  height: 900,
  check: { warnings: [], rejections: [], pending_reason: null },
  created_at: '2026-12-18T10:00:00Z',
  urls: { thumb: 'http://files/thumb.jpg', working: 'http://files/working.jpg', original: null },
  ...overrides,
})
