import { afterEach, describe, expect, it, vi } from 'vitest'

import { prepareImage } from './prepareImage'

afterEach(() => vi.unstubAllGlobals())

const jpeg = (bytes = 10) => new File([new Uint8Array(bytes)], 'house.jpg', { type: 'image/jpeg' })

describe('prepareImage', () => {
  it('sends the original when the browser cannot decode images this way', async () => {
    vi.stubGlobal('createImageBitmap', undefined)
    const file = jpeg()
    expect(await prepareImage(file)).toBe(file)
  })

  it('sends the original when the browser cannot read the file (for example HEIC)', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('cannot decode')))
    const file = new File(['x'], 'iphone.heic', { type: 'image/heic' })
    expect(await prepareImage(file)).toBe(file)
  })

  it('leaves a small photo untouched', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1600, height: 1200, close }))
    const file = jpeg(500_000)
    expect(await prepareImage(file)).toBe(file)
    expect(close).toHaveBeenCalled()
  })
})
