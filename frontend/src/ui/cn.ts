export type ClassValue = string | false | null | undefined

/** Join class names, skipping anything that is not a string. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ')
}
