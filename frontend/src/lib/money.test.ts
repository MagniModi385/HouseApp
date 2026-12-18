import { describe, expect, it } from 'vitest'

import { formatMoney, formatMoneyWhole, formatShare, fromMinor, shareOf, toMinor } from './money'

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

  it('rounds to whole rupees for rough figures, keeping the Indian grouping', () => {
    expect(formatMoneyWhole(2420723)).toBe('₹24,207')
    expect(formatMoneyWhole(2420750)).toBe('₹24,208')
    expect(formatMoneyWhole(123456789)).toBe('₹12,34,568')
  })

  it('works out a share of a whole for the cost bars', () => {
    expect(shareOf(25, 100)).toBe(25)
    expect(shareOf(5, 0)).toBe(0)
    expect(shareOf(-5, 100)).toBe(0)
    expect(shareOf(300, 100)).toBe(100)
    expect(formatShare(1110900, 1165200)).toBe('95%')
    expect(formatShare(543, 1165200)).toBe('<1%')
    expect(formatShare(0, 1165200)).toBe('0%')
    expect(formatShare(1, 0)).toBe('0%')
  })
})
