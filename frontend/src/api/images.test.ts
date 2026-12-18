import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '../store/authStore'
import { resetAfterEachTest } from '../test/hooks'
import { mockApi, tokenResponse, user } from '../test/mockApi'
import { uploadImage } from './images'

resetAfterEachTest()
afterEach(() => vi.useRealTimers())

interface Reply {
  status?: number
  body?: unknown
  networkError?: boolean
}

/** A stand-in for XMLHttpRequest that answers from a script, one reply per request. */
function fakeXhr(replies: Reply[]) {
  const sent: { url: string; auth: string | null; form: FormData }[] = []
  class FakeXHR {
    upload: { onprogress: ((e: unknown) => void) | null } = { onprogress: null }
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    withCredentials = false
    status = 0
    responseText = ''
    private headers: Record<string, string> = {}
    private url = ''
    open(_method: string, url: string) {
      this.url = url
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name] = value
    }
    send(form: FormData) {
      sent.push({ url: this.url, auth: this.headers.Authorization ?? null, form })
      const reply = replies.shift() ?? { status: 200, body: {} }
      queueMicrotask(() => {
        if (reply.networkError) return this.onerror?.()
        this.status = reply.status ?? 200
        this.responseText = JSON.stringify(reply.body ?? {})
        this.onload?.()
      })
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXHR)
  return sent
}

const ok = { image: { id: 'i1' }, job_id: 'j1' }

describe('uploadImage', () => {
  it('sends the file and side with the access token', async () => {
    useAuthStore.getState().setSession('tok', user)
    const sent = fakeXhr([{ status: 202, body: ok }])
    const file = new Blob(['abc'], { type: 'image/jpeg' })

    const result = await uploadImage('p1', file, 'house.jpg', 'rear')

    expect(result).toEqual(ok)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('/api/v1/projects/p1/images')
    expect(sent[0].auth).toBe('Bearer tok')
    expect(sent[0].form.get('side')).toBe('rear')
    expect((sent[0].form.get('file') as File).name).toBe('house.jpg')
  })

  it('leaves the side out when it is not set', async () => {
    const sent = fakeXhr([{ status: 202, body: ok }])
    await uploadImage('p1', new Blob(['a']), 'a.jpg', null)
    expect(sent[0].form.has('side')).toBe(false)
  })

  it('tries again when the connection drops', async () => {
    vi.useFakeTimers()
    const sent = fakeXhr([{ networkError: true }, { networkError: true }, { status: 202, body: ok }])
    const promise = uploadImage('p1', new Blob(['a']), 'a.jpg', 'front')
    await vi.advanceTimersByTimeAsync(5000)
    await expect(promise).resolves.toEqual(ok)
    expect(sent).toHaveLength(3)
  })

  it('gives up after three dropped connections', async () => {
    vi.useFakeTimers()
    const sent = fakeXhr([{ networkError: true }, { networkError: true }, { networkError: true }])
    const promise = uploadImage('p1', new Blob(['a']), 'a.jpg', 'front')
    const failed = expect(promise).rejects.toMatchObject({ error_code: 'NETWORK_ERROR' })
    await vi.advanceTimersByTimeAsync(5000)
    await failed
    expect(sent).toHaveLength(3)
  })

  it('refreshes an expired session once and repeats the upload', async () => {
    useAuthStore.getState().setSession('old', user)
    const sent = fakeXhr([
      { status: 401, body: { error_code: 'TOKEN_EXPIRED', message: 'expired' } },
      { status: 202, body: ok },
    ])
    mockApi({ 'POST /auth/refresh': () => ({ body: tokenResponse('new') }) })

    await expect(uploadImage('p1', new Blob(['a']), 'a.jpg', null)).resolves.toEqual(ok)
    expect(sent.map((s) => s.auth)).toEqual(['Bearer old', 'Bearer new'])
  })

  it('passes a refusal on with its code', async () => {
    const sent = fakeXhr([
      { status: 400, body: { error_code: 'IMAGE_BLURRY', message: 'blurry' } },
    ])
    await expect(uploadImage('p1', new Blob(['a']), 'a.jpg', null)).rejects.toMatchObject({
      status: 400,
      error_code: 'IMAGE_BLURRY',
    })
    expect(sent).toHaveLength(1)
  })
})
