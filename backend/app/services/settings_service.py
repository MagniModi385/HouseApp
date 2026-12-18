"""Admin-editable settings (D3, plan P2.6).

Environment variables give the defaults; a value saved by an admin wins. Reads are cached
for 30 seconds so the API and the worker don't query the table on every call.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models.app_setting import AppSetting

logger = logging.getLogger("houseapp.settings")

CACHE_SECONDS = 30.0
SETTING_KEYS = (
    "ai_daily_budget_usd",
    "ai_user_daily_quota",
    "ai_max_concurrent_per_user",
    "ai_enabled",
    "reject_other_buildings",
)

_lock = threading.Lock()
_cache: tuple[float, dict[str, float | int | bool], list[str]] | None = None


def defaults(settings: Settings) -> dict[str, float | int | bool]:
    return {
        "ai_daily_budget_usd": settings.ai_daily_budget,
        "ai_user_daily_quota": settings.ai_user_daily_quota,
        "ai_max_concurrent_per_user": settings.ai_max_concurrent_per_user,
        "ai_enabled": settings.ai_enabled,
        "reject_other_buildings": settings.reject_other_buildings,
    }


def clear_cache() -> None:
    global _cache
    with _lock:
        _cache = None


def get_effective(db: Session, settings: Settings) -> tuple[dict, list[str]]:
    """(values, saved keys). Saved values override the defaults."""
    global _cache
    now = time.monotonic()
    with _lock:
        if _cache is not None and now - _cache[0] < CACHE_SECONDS:
            return dict(_cache[1]), list(_cache[2])
    values = defaults(settings)
    saved: list[str] = []
    for row in db.execute(select(AppSetting)).scalars():
        if row.key in SETTING_KEYS:
            values[row.key] = row.value
            saved.append(row.key)
    with _lock:
        _cache = (now, dict(values), list(saved))
    return values, saved


def save(db: Session, changes: dict[str, float | int | bool], user_id: uuid.UUID) -> None:
    for key, value in changes.items():
        if key not in SETTING_KEYS:
            raise ValueError(f"unknown setting: {key}")
        row = db.get(AppSetting, key)
        if row is None:
            db.add(AppSetting(key=key, value=value, updated_by=user_id))
        else:
            row.value = value
            row.updated_by = user_id
        logger.info("setting %s changed to %r by user %s", key, value, user_id)
    db.commit()
    clear_cache()
