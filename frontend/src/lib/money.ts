/** Money is kept in minor units (paise). Indian digit grouping: 12,34,567. */
export function formatMoney(minor: number, currency = 'INR'): string {
  const digits = {
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency, ...digits }).format(
      minor / 100,
    )
  } catch {
    // an unknown currency code must not break the page
    return `${currency} ${new Intl.NumberFormat('en', digits).format(minor / 100)}`
  }
}

/** What a person typed in rupees, as paise. Empty or invalid gives null. */
export function toMinor(text: string): number | null {
  const value = Number(text.replace(/,/g, '').trim())
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100)
}

export const fromMinor = (minor: number | null): string =>
  minor == null ? '' : String(Math.round(minor) / 100)

/** Whole rupees, no paise: for rough figures such as a share or a cost per square foot. */
export const formatMoneyWhole = (minor: number, currency = 'INR'): string =>
  formatMoney(Math.round(minor / 100) * 100, currency)

/** `part` as a percentage of `whole`, 0 to 100. A whole of nothing gives 0. */
export function shareOf(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0
  return Math.min(100, (part / whole) * 100)
}

/** A share for the screen: "95%", and "<1%" for a sliver, so a small part is never shown as nothing. */
export function formatShare(part: number, whole: number): string {
  const share = shareOf(part, whole)
  if (share === 0) return '0%'
  return share < 1 ? '<1%' : `${Math.round(share)}%`
}
