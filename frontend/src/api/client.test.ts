import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, tokenResponse, user } from '../test/mockApi'
import { useAuthStore } from '../store/authStore'
import { ApiError, apiFetch } from './client'

const expired = { status: 401, body: { error_code: 'TOKEN_EXPIRED', message: 'expired' } }

resetAfterEachTest()

describe('apiFetch', () => {
  it('refreshes silently on one 401 and repeats the request', async () => {
    useAuthStore.getState().setSession('old', user)
    let projectCalls = 0
    const { calls } = mockApi({
      'GET /projects': () => (++projectCalls === 1 ? expired : { body: [] }),
      'POST /auth/refresh': () => ({ body: tokenResponse('new') }),
    })

    await expect(apiFetch('/projects')).resolves.toEqual([])

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /projects',
      'POST /auth/refresh',
      'GET /projects',
    ])
    expect(calls[0].auth).toBe('Bearer old')
    expect(calls[2].auth).toBe('Bearer new')
    expect(useAuthStore.getState().accessToken).toBe('new')
  })

  it('signs out when the refresh fails', async () => {
    useAuthStore.getState().setSession('old', user)
    mockApi({
      'GET /projects': () => expired,
      'POST /auth/refresh': () => ({
        status: 401,
        body: { error_code: 'REFRESH_INVALID', message: 'no' },
      }),
    })

    await expect(apiFetch('/projects')).rejects.toBeInstanceOf(ApiError)
    expect(useAuthStore.getState().status).toBe('signedOut')
    expect(useAuthStore.getState().accessToken).toBeNull()
  })

  it('does not try to refresh when signing in fails', async () => {
    const { calls } = mockApi({
      'POST /auth/login': () => ({
        status: 401,
        body: { error_code: 'INVALID_CREDENTIALS', message: 'no' },
      }),
    })

    await expect(apiFetch('/auth/login', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      error_code: 'INVALID_CREDENTIALS',
    })
    expect(calls).toHaveLength(1)
  })

  it('shares one refresh between requests that expire together', async () => {
    useAuthStore.getState().setSession('old', user)
    const seen = new Set<string>()
    const { calls } = mockApi({
      'GET /a': (call) => (call.auth === 'Bearer old' ? expired : { body: ['a'] }),
      'GET /b': (call) => (call.auth === 'Bearer old' ? expired : { body: ['b'] }),
      'POST /auth/refresh': () => {
        seen.add('refresh')
        return { body: tokenResponse('new') }
      },
    })

    const [a, b] = await Promise.all([apiFetch('/a'), apiFetch('/b')])

    expect([a, b]).toEqual([['a'], ['b']])
    expect(calls.filter((c) => c.path === '/auth/refresh')).toHaveLength(1)
  })

  it('retries when another window refreshed at the same moment', async () => {
    let refreshCalls = 0
    mockApi({
      'POST /auth/refresh': () =>
        ++refreshCalls === 1
          ? { status: 401, body: { error_code: 'REFRESH_RACE', message: 'race' } }
          : { body: tokenResponse('new') },
    })
    const { refreshSession } = await import('./client')

    await expect(refreshSession()).resolves.toBe(true)
    expect(refreshCalls).toBe(2)
    expect(useAuthStore.getState().status).toBe('signedIn')
  })
})
