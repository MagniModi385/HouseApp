import type { ImageStatus } from '../../api/images'
import type { Tone } from '../../ui'

// The words are what the tests and the browser scripts look for: do not reword them.
export const STATUS_LABELS: Record<ImageStatus, string> = {
  checking: 'Checking…',
  accepted: 'Looks good',
  accepted_with_warnings: 'Usable, with notes',
  rejected: "Can't be used",
  check_pending: 'Automatic check delayed',
}

export const STATUS_TONES: Record<ImageStatus, Tone> = {
  checking: 'neutral',
  accepted: 'ok',
  accepted_with_warnings: 'warn',
  rejected: 'bad',
  check_pending: 'warn',
}
