import { afterEach, describe, expect, it, vi } from 'vitest'

import { uuid } from './uuid'

const FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uuid', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('makes a version 4 id', () => {
    expect(uuid()).toMatch(FORMAT)
  })

  it('still works where crypto.randomUUID is missing (a page that is not https)', () => {
    const real = crypto.getRandomValues.bind(crypto)
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real(a) })
    const a = uuid()
    expect(a).toMatch(FORMAT)
    expect(uuid()).not.toBe(a)
  })
})
