export interface ErrorCopy {
  message: string
  fix?: string
}

// Appendix A of docs/implementation-plan.md. Every code maps to a plain-language
// message; the UI never shows a raw code or a stack trace.
export const errorCopy: Record<string, ErrorCopy> = {
  // Upload guardrails
  FILE_TOO_LARGE: {
    message: 'The file is over 15 MB.',
    fix: 'Try again; the app compresses photos for you.',
  },
  UNSUPPORTED_FORMAT: {
    message: 'That file type is not supported.',
    fix: 'Use a JPEG, PNG, WebP or HEIC photo.',
  },
  IMAGE_TOO_LARGE: {
    message: 'The image is too large to process.',
    fix: 'Take the photo at normal phone-camera size.',
  },
  RESOLUTION_TOO_LOW: {
    message: 'The photo is too small.',
    fix: 'Take it with the phone camera at full size.',
  },
  IMAGE_BLURRY: {
    message: 'The photo is blurry.',
    fix: 'Hold the phone still or tap to focus, then take it again.',
  },
  TOO_DARK: {
    message: 'The photo is too dark.',
    fix: 'Take the photo in daylight, with the sun behind you.',
  },
  OVEREXPOSED: {
    message: 'The photo is too bright.',
    fix: 'Take the photo in daylight, with the sun behind you.',
  },
  DUPLICATE_PHOTO: {
    message: 'This looks like a photo you have already added.',
  },
  CONTENT_NOT_ALLOWED: {
    message: 'This photo cannot be used.',
  },
  NOT_EXTERIOR: {
    message: 'Use a photo of the outside of the house.',
  },
  NOT_A_PHOTO: {
    message: 'Use a real photo, not a drawing or a screenshot.',
  },
  OUT_OF_SCOPE_BUILDING: {
    message: 'Only houses and small low-rise buildings are supported.',
  },
  MULTIPLE_BUILDINGS: {
    message: 'More than one building is visible.',
    fix: 'You can mark your own building in the next step.',
  },
  HOUSE_CUT_OFF: {
    message: 'Part of the house is outside the photo and will not be counted.',
  },
  CHECK_PENDING: {
    message: 'The automatic check is delayed.',
    fix: 'You can carry on.',
  },
  DETECTION_UNAVAILABLE: {
    message: 'Automatic outlining is unavailable.',
    fix: 'Draw the parts by hand.',
  },
  PLANE_TOO_OBLIQUE: {
    message: 'This wall is too angled for a single-reference measurement.',
    fix: "Enter the wall's width and height, or two measured lengths.",
  },
  MATERIAL_NOT_APPLICABLE: {
    message: "This material can't be used on this part.",
  },
  VERSION_CONFLICT: {
    message: 'This project changed in another window.',
    fix: 'Reload to continue.',
  },
  AI_QUOTA_EXCEEDED: {
    message: "Today's limit for automatic checks is reached.",
    fix: 'You can still draw, measure and preview.',
  },
  ADMIN_REQUIRED: {
    message: 'Only an administrator can change this.',
  },
  // Accounts and projects
  NOT_AUTHENTICATED: { message: 'Please sign in to continue.' },
  TOKEN_EXPIRED: { message: 'Your session has ended.', fix: 'Sign in again.' },
  TOKEN_INVALID: { message: 'Your session is not valid any more.', fix: 'Sign in again.' },
  REFRESH_INVALID: { message: 'Your session has ended.', fix: 'Sign in again.' },
  REFRESH_EXPIRED: { message: 'Your session has ended.', fix: 'Sign in again.' },
  REFRESH_REUSED: {
    message: 'Your session was closed for safety.',
    fix: 'Sign in again.',
  },
  REFRESH_RACE: { message: 'Your session is being renewed.', fix: 'Try again in a moment.' },
  INVALID_CREDENTIALS: {
    message: 'The e-mail or password is not correct.',
    fix: 'Check them and try again.',
  },
  EMAIL_ALREADY_REGISTERED: {
    message: 'An account with this e-mail already exists.',
    fix: 'Sign in instead.',
  },
  RATE_LIMITED: {
    message: 'Too many attempts.',
    fix: 'Wait a minute and try again.',
  },
  PROJECT_NOT_FOUND: { message: 'That project could not be found.' },
  // API and transport errors
  JOB_NOT_FOUND: { message: 'That task could not be found.' },
  JOB_NOT_CANCELLABLE: { message: 'That task has already finished.' },
  VALIDATION_ERROR: { message: 'Some of the details entered are not valid.' },
  NETWORK_ERROR: {
    message: 'Could not reach the server.',
    fix: 'Check your connection and try again.',
  },
  NOT_READY: { message: 'The service is not ready yet.' },
  INTERNAL_ERROR: { message: 'Something went wrong. Please try again.' },
  HTTP_ERROR: { message: 'Something went wrong. Please try again.' },
}

const fallbackCopy: ErrorCopy = {
  message: 'Something went wrong. Please try again.',
}

export function getErrorCopy(code: string): ErrorCopy {
  return errorCopy[code] ?? fallbackCopy
}
