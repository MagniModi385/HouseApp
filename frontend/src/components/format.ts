/** A date and time for the lists on the estimate and report screens: "18 Dec 2026, 03:30 pm". */
export const formatWhen = (iso: string): string =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

/** A file size in plain words: "2.4 MB", "340 KB". Empty when it is not known. */
export const formatSize = (bytes: number | null): string =>
  bytes == null ? '' : bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`
