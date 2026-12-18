"""The `guardrail_check` job: Stage 2 of the photo checks (plan P3.3).

One vision call per photo. The answer is turned into a verdict by rules in code. When the
model can't be used (switched off, over the limit, down, misconfigured) the photo goes to
`check_pending`: the user can still draw and measure, and can ask for a re-check later.
"""

from __future__ import annotations

import logging
import uuid

from sqlalchemy.orm import Session

from app.ai.providers.base import ProviderError, ProviderUnavailable, VisionResult
from app.ai.providers.factory import get_vision_provider
from app.config import get_settings
from app.job_errors import JobError
from app.models.ai_call import AiCall
from app.models.image import Image
from app.models.job import Job
from app.models.project import Project
from app.services import guardrails, settings_service
from app.services.ai_limits import why_not_allowed
from app.storage import get_storage

logger = logging.getLogger("houseapp.guardrails")


def _pending(session: Session, image: Image, reason: str) -> dict:
    result = dict(image.check_result or {})
    result["pending_reason"] = reason
    image.check_result = result
    image.status = "check_pending"
    session.commit()
    return {"status": "check_pending", "reason": reason}


def _record_call(
    session: Session,
    job: Job,
    owner_id: uuid.UUID,
    status: str,
    provider: str,
    model: str,
    result: VisionResult | None = None,
) -> None:
    session.add(
        AiCall(
            job_id=job.id,
            user_id=owner_id,
            provider=provider,
            model=model,
            purpose="guardrail_check",
            latency_ms=result.latency_ms if result else None,
            units=float((result.input_tokens or 0) + (result.output_tokens or 0))
            if result
            else None,
            cost_estimate=result.cost_usd if result else 0.0,
            status=status,
        )
    )


def guardrail_check_handler(session: Session, job: Job) -> dict:
    image = session.get(Image, uuid.UUID(job.payload["image_id"]))
    if image is None:  # deleted while the job waited
        return {"skipped": "image deleted"}
    project = session.get(Project, image.project_id)
    if project is None:
        return {"skipped": "project deleted"}
    owner_id = project.owner_id
    settings = get_settings()

    reason = why_not_allowed(session, owner_id, settings)
    if reason:
        return _pending(session, image, reason)

    try:
        provider = get_vision_provider(settings)
    except ProviderUnavailable as exc:
        logger.warning("vision provider not usable: %s", exc)
        return _pending(session, image, "PROVIDER_UNAVAILABLE")

    jpeg = get_storage().get_bytes(image.working_key)
    try:
        result = provider.check_image(jpeg)
    except ProviderUnavailable as exc:
        _record_call(session, job, owner_id, "error", provider.name, provider.model)
        session.commit()
        if exc.retryable and job.attempts < job.max_attempts:
            raise JobError(str(exc)) from exc
        return _pending(session, image, "PROVIDER_UNAVAILABLE")
    except ProviderError as exc:
        _record_call(session, job, owner_id, "error", provider.name, provider.model)
        return _pending(session, image, exc.code)

    _record_call(session, job, owner_id, "ok", result.provider, result.model, result)
    limits, _saved = settings_service.get_effective(session, settings)
    verdict = guardrails.evaluate(
        result.check, reject_other=bool(limits.get("reject_other_buildings", True))
    )

    check = dict(image.check_result or {})
    stage1 = list(check.get("stage1_warnings", []))
    warnings = stage1 + [w for w in verdict.warnings if w not in stage1]
    check.update(
        {
            "warnings": warnings,
            "rejections": verdict.rejections,
            "pending_reason": None,
            "building_type": result.check.building_type,
            "storeys_visible": result.check.storeys_visible,
            "vision_confidence": result.check.confidence,
        }
    )
    image.check_result = check
    if verdict.rejections:
        image.status = "rejected"
    else:
        image.status = "accepted_with_warnings" if warnings else "accepted"
    session.commit()
    return {"status": image.status}
