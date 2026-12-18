"""Cleaning of text that users type and that later appears on screen, in files and in the PDF."""

import unicodedata


def clean_text(value: str) -> str:
    """Remove control and invisible formatting characters, collapse white space, trim.

    Markup such as <b> is kept as plain text: every place that shows a name escapes it.
    """
    kept = "".join(
        " " if ch.isspace() else ch
        for ch in value
        if not unicodedata.category(ch).startswith("C") or ch.isspace()
    )
    return " ".join(kept.split())


def clean_name(value: str) -> str:
    cleaned = clean_text(value)
    if not cleaned:
        raise ValueError("the name must contain visible characters")
    return cleaned
