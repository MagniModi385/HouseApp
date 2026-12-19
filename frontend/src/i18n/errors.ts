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
    fix: 'Photos sent on WhatsApp or screenshots are often this small. Use the original from your phone\'s camera or gallery.',
  },
  SMALL_PHOTO: {
    message: 'The photo is small.',
    fix: 'It can be used, but the outlines will be less exact. A photo straight from the phone camera works best.',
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
  // Photo checks done by the model, and the checks being delayed
  EXTREME_ANGLE: {
    message: 'The photo was taken at a steep angle.',
    fix: 'Stand further back and face the wall straight on if you can.',
  },
  HEAVY_OCCLUSION: {
    message: 'Something large hides much of the house.',
    fix: 'Take it from a spot where trees or vehicles are not in the way.',
  },
  NIGHT_PHOTO: {
    message: 'The photo was taken in the dark.',
    fix: 'Daylight works best, with the sun behind you.',
  },
  WATERMARK: {
    message: 'The photo has a watermark.',
    fix: 'It can still be used, but a plain photo is easier to outline.',
  },
  AI_DISABLED: {
    message: 'Automatic checks are switched off for now.',
    fix: 'You can carry on. An administrator can switch them on.',
  },
  PROVIDER_UNAVAILABLE: {
    message: 'The automatic check service is not available right now.',
    fix: 'You can carry on and check again later.',
  },
  VISION_BAD_ANSWER: {
    message: 'The automatic check could not read this photo.',
    fix: 'You can carry on, or check again later.',
  },
  PROJECT_IMAGE_LIMIT: {
    message: 'This project already has the most photos it can hold.',
    fix: 'Remove one you no longer need.',
  },
  IMAGE_NOT_FOUND: { message: 'That photo could not be found.' },
  SIDE_NOT_FOUND: { message: 'That side of the house does not exist.' },
  SEGMENT_OUT_OF_IMAGE: { message: 'That spot is outside the photo.' },
  SEGMENT_NEEDS_A_CLICK: { message: 'Click on the part first.' },
  SEGMENT_BOX_TOO_SMALL: { message: 'The box is too small.', fix: 'Draw a bigger box around the part.' },
  SEGMENT_REFUSED: { message: 'That click could not be used.', fix: 'Try another spot.' },
  SEGMENT_NO_OUTLINE: { message: 'No outline could be made there.', fix: 'Try another spot, or draw it by hand.' },
  IMAGE_REJECTED: { message: 'This photo cannot be used.' },
  VARIANT_LIMIT: {
    message: 'A project can hold 10 designs.',
    fix: 'Delete one you no longer need.',
  },
  TOO_MANY_OPEN_JOBS: {
    message: 'Too many previews or reports are being made.',
    fix: 'Wait for them to finish, then try again.',
  },
  REPORT_NOT_FOUND: { message: 'That report does not exist.' },
  REPORT_FAILED: { message: 'The PDF could not be built.', fix: 'Press Make a report to try again.' },
  REPORT_NOT_READY: { message: 'The report is not ready yet.', fix: 'Wait a moment and try again.' },
  RENDER_NOT_FOUND: { message: 'That preview does not exist.' },
  VARIANT_NOT_FOUND: { message: 'That design does not exist.' },
  MATERIAL_NOT_FOUND: { message: 'That material is not available.' },
  ASSIGNMENT_TARGET_INVALID: { message: 'That part could not be found.' },
  ASSIGNMENT_DUPLICATE: { message: 'A part can have only one material.' },
  SIDE_NOT_MANUAL: {
    message: 'This side takes its materials from the photo.',
    fix: 'Pick a material on the photo, or type this side\u2019s size first.',
  },
  OPTION_INVALID: { message: 'That colour, coat count or tile size is not available for this material.' },
  REGION_NOT_FOUND: { message: 'That part of the photo does not exist any more.' },
  IMAGE_NOT_RECHECKABLE: { message: 'That photo does not need a new check.' },
  LABEL_INVALID: { message: 'That kind of part has no material advice.' },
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

/** The numbers an error may carry (the server sends them in `details`). */
export type ErrorDetails = Record<string, unknown> | null | undefined

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export function getErrorCopy(code: string, details?: ErrorDetails): ErrorCopy {
  const copy = errorCopy[code] ?? fallbackCopy
  if (code === 'RESOLUTION_TOO_LOW' && details) {
    const { width, height, min_long_side: long, min_short_side: short } = details
    if (isNumber(width) && isNumber(height) && isNumber(long) && isNumber(short)) {
      return {
        message: `The photo is only ${width} × ${height} pixels.`,
        fix: `The smallest we can use is ${long} × ${short}. ${copy.fix ?? ''}`.trim(),
      }
    }
  }
  return copy
}
