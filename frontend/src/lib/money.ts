/** Money is kept in minor units (paise). Indian digit grouping: 12,34,567. */
export function formatMoney(minor: number, currency = 'INR'): string {
  const formatter = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', {
    style: 'currency',
    currency,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return formatter.format(minor / 100)
}

/** What a person typed in rupees, as paise. Empty or invalid gives null. */
export function toMinor(text: string): number | null {
  const value = Number(text.replace(/,/g, '').trim())
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100)
}

export const fromMinor = (minor: number | null): string =>
  minor == null ? '' : String(Math.round(minor) / 100)
