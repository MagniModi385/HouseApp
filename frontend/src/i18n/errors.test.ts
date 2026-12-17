import { describe, expect, it } from 'vitest'

import { getErrorCopy } from './errors'

describe('error copy', () => {
  it('maps a known error code to plain language', () => {
    expect(getErrorCopy('NOT_EXTERIOR').message).toMatch(/outside of the house/i)
  })

  it('falls back for an unknown code', () => {
    expect(getErrorCopy('SOMETHING_NEW').message).toMatch(/something went wrong/i)
  })
})
