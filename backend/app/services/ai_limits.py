"""The admin-set AI limits (D3, plan P2.6) applied to a job about to call a model."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models.ai_call import AiCall
from app.services import settings_service


def start_of_utc_day(now: datetime | None = None) -> datetime:
    moment = now or datetime.now(UTC)
    return moment.replace(hour=0, minute=0, second=0, microsecond=0)


def why_not_allowed(db: Session, user_id: uuid.UUID, settings: Settings) -> str | None:
    """None when the call may go ahead, else the reason code."""
    limits, _ = settings_service.get_effective(db, settings)
    if not limits["ai_enabled"]:
        return "AI_DISABLED"

    day = start_of_utc_day()
    used = db.scalar(
        select(func.count())
        .select_from(AiCall)
        .where(AiCall.user_id == user_id, AiCall.created_at >= day)
    )
    if (used or 0) >= limits["ai_user_daily_quota"]:
        return "AI_QUOTA_EXCEEDED"

    spent = db.scalar(
        select(func.coalesce(func.sum(AiCall.cost_estimate), 0.0)).where(AiCall.created_at >= day)
    )
    # Stop once the day's spend reaches the budget; free and local models cost nothing.
    if (spent or 0.0) > 0 and spent >= limits["ai_daily_budget_usd"]:
        return "AI_QUOTA_EXCEEDED"
    return None
