"""Short English messages for the codes in plan Appendix A.

The web app shows its own plain-language copy (frontend/src/i18n/errors.ts); these are for
API clients and logs.
"""

MESSAGES: dict[str, str] = {
    "FILE_TOO_LARGE": "The file is over 15 MB",
    "UNSUPPORTED_FORMAT": "Use a JPEG, PNG, WebP or HEIC photo",
    "IMAGE_TOO_LARGE": "The image is too large to process",
    "RESOLUTION_TOO_LOW": "The photo is too small",
    "SMALL_PHOTO": "The photo is small, so outlines will be less exact",
    "IMAGE_BLURRY": "The photo is blurry",
    "TOO_DARK": "The photo is too dark",
    "OVEREXPOSED": "The photo is too bright",
    "DUPLICATE_PHOTO": "This looks like a photo you already added",
    "CONTENT_NOT_ALLOWED": "This photo can't be used",
    "NOT_EXTERIOR": "Use a photo of the outside of the house",
    "NOT_A_PHOTO": "Use a real photo, not a drawing or a screenshot",
    "OUT_OF_SCOPE_BUILDING": "Only houses and small low-rise buildings are supported",
    "MULTIPLE_BUILDINGS": "More than one building is in the photo",
    "HOUSE_CUT_OFF": "Part of the house is outside the photo",
    "EXTREME_ANGLE": "The photo was taken at a steep angle",
    "HEAVY_OCCLUSION": "Something large hides much of the house",
    "NIGHT_PHOTO": "The photo was taken in the dark",
    "WATERMARK": "The photo has a watermark",
    "CHECK_PENDING": "The automatic check is delayed",
    "PROJECT_IMAGE_LIMIT": "This project already has the most photos it can hold",
    "IMAGE_NOT_FOUND": "Photo not found",
    "SIDE_NOT_FOUND": "That side of the house does not exist",
}


def message_for(code: str) -> str:
    return MESSAGES.get(code, code)
