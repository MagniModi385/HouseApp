import { describe, expect, it } from 'vitest'

import { formatMoney, fromMinor, toMinor } from './money'

describe('money', () => {
  it('groups digits the Indian way and hides empty paise', () => {
    expect(formatMoney(432000)).toBe('₹4,320')
    expect(formatMoney(123456789)).toBe('₹12,34,567.89')
    expect(formatMoney(50)).toBe('₹0.50')
  })

  it('turns typed rupees into paise and back', () => {
    expect(toMinor('600')).toBe(60000)
    expect(toMinor('1,234.50')).toBe(123450)
    expect(toMinor('')).toBeNull()
    expect(toMinor('abc')).toBeNull()
    expect(toMinor('-5')).toBeNull()
    expect(fromMinor(48000)).toBe('480')
    expect(fromMinor(null)).toBe('')
  })
})
