import { describe, expect, it } from 'vitest'

import { getErrorCopy } from './errors'

describe('error copy', () => {
  it('maps a known error code to plain language', () => {
    expect(getErrorCopy('NOT_EXTERIOR').message).toMatch(/outside of the house/i)
  })

  it('says how small a too-small photo is, and how small is allowed', () => {
    const copy = getErrorCopy('RESOLUTION_TOO_LOW', { width: 600, height: 400, min_long_side: 640, min_short_side: 480 })
    expect(copy.message).toBe('The photo is only 600 × 400 pixels.')
    expect(copy.fix).toMatch(/smallest we can use is 640 × 480/)
    // without the numbers, the plain version
    expect(getErrorCopy('RESOLUTION_TOO_LOW').message).toBe('The photo is too small.')
    expect(getErrorCopy('RESOLUTION_TOO_LOW', { width: 'x' }).message).toBe('The photo is too small.')
  })

  it('has a note for a small photo that is still used', () => {
    expect(getErrorCopy('SMALL_PHOTO').message).toMatch(/small/i)
  })

  it('falls back for an unknown code', () => {
    expect(getErrorCopy('SOMETHING_NEW').message).toMatch(/something went wrong/i)
  })
})
