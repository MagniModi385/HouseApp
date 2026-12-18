"""Cost estimates, project rates and design comparison (plan P8.2, P8.3)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response
from sqlalchemy import select

from app.dependencies.auth import DbSession, OwnedProject, OwnedVariant
from app.errors import AppError
from app.models.estimate import Estimate
from app.models.estimate import RateOverride as RateOverrideRow
from app.models.material import Material
from app.models.project import Project
from app.models.variant import Assignment, Variant
from app.schemas.estimate import (
    CompareEntry,
    CompareRead,
    EstimateRead,
    RateOverridesPut,
    RateOverridesRead,
    RateRow,
)
from app.services import estimates as svc

router = APIRouter(tags=["estimates"])


def _read(row: Estimate, variant: Variant, current_hash: str) -> EstimateRead:
    snap = row.snapshot
    return EstimateRead(
        id=row.id,
        variant_id=row.variant_id,
        created_at=row.created_at,
        stale=row.input_hash != current_hash,
        lines=row.lines,
        totals=row.totals,
        assumptions=snap.get("assumptions", []),
        warnings=snap["quantities"]["warnings"],
        currency=snap["project"]["currency"],
        variant_name=snap["variant"]["name"],
    )


def _project_of(db: DbSession, variant: Variant) -> Project:
    return db.get_one(Project, variant.project_id)


@router.post("/variants/{variant_id}/estimate", response_model=EstimateRead)
def make_estimate(variant: OwnedVariant, db: DbSession, response: Response) -> EstimateRead:
    """Work the estimate out and keep it. The same inputs give the estimate already kept."""
    project = _project_of(db, variant)
    computed = svc.compute(db, project, variant)
    row, created = svc.save(db, variant, computed)
    response.status_code = 201 if created else 200
    return _read(row, variant, computed["hash"])


@router.get("/variants/{variant_id}/estimate", response_model=EstimateRead | None)
def latest_estimate(variant: OwnedVariant, db: DbSession) -> EstimateRead | None:
    row = svc.latest(db, variant)
    if row is None:
        return None
    computed = svc.compute(db, _project_of(db, variant), variant)
    return _read(row, variant, computed["hash"])


@router.get("/projects/{project_id}/estimates/compare", response_model=CompareRead)
def compare(
    project: OwnedProject,
    db: DbSession,
    variants: Annotated[str, Query(description="Design ids, separated by commas")],
) -> CompareRead:
    try:
        ids = [uuid.UUID(v) for v in variants.split(",") if v.strip()]
    except ValueError as exc:
        raise AppError(422, "VARIANT_NOT_FOUND", "Those designs could not be found") from exc
    if not 1 <= len(ids) <= 10:
        raise AppError(422, "VARIANT_NOT_FOUND", "Pick between one and ten designs")
    entries, categories = [], set()
    for variant_id in ids:
        variant = db.get(Variant, variant_id)
        if variant is None or variant.project_id != project.id:
            raise AppError(404, "VARIANT_NOT_FOUND", "Design not found")
        totals = svc.compute(db, project, variant)["totals"]
        categories |= set(totals["by_category"])
        entries.append(CompareEntry(variant_id=variant.id, name=variant.name, totals=totals))
    return CompareRead(variants=entries, categories=sorted(categories))


# ------------------------------------------------------------------ rates
def _rate_rows(db: DbSession, project: Project) -> RateOverridesRead:
    """The materials this project uses (any design), with catalogue and project figures."""
    variant_ids = list(
        db.execute(select(Variant.id).where(Variant.project_id == project.id)).scalars()
    )
    used: set[uuid.UUID] = set()
    if variant_ids:
        used = set(
            db.execute(
                select(Assignment.material_id).where(Assignment.variant_id.in_(variant_ids))
            ).scalars()
        )
        # helpers bought with them (primer, adhesive, grout) are rated too
        for m in db.execute(select(Material).where(Material.id.in_(used))).scalars():
            if m.accessories:
                used |= set(
                    db.execute(
                        select(Material.id).where(Material.slug.in_(m.accessories))
                    ).scalars()
                )
    overrides = {
        o.material_id: o
        for o in db.execute(
            select(RateOverrideRow).where(RateOverrideRow.project_id == project.id)
        ).scalars()
    }
    used |= set(overrides)
    rows = []
    for m in db.execute(
        select(Material).where(Material.id.in_(used)).order_by(Material.category, Material.name)
    ).scalars():
        o = overrides.get(m.id)
        rows.append(
            RateRow(
                material_id=m.id,
                slug=m.slug,
                name=m.name,
                category=m.category,
                unit=m.unit,
                labour_unit=m.labour_unit,
                catalogue_rate_minor=m.rate_per_unit_minor,
                catalogue_labour_minor=m.labour_rate_minor,
                catalogue_wastage_pct=m.wastage_pct,
                rates_updated_at=m.rates_updated_at,
                rates_source=m.rates_source,
                is_sample=m.rates_source.startswith("sample"),
                rate_per_unit_minor=o.rate_per_unit_minor if o else None,
                labour_rate_minor=o.labour_rate_minor if o else None,
                wastage_pct=o.wastage_pct if o else None,
            )
        )
    return RateOverridesRead(rows=rows)


@router.get("/projects/{project_id}/rate-overrides", response_model=RateOverridesRead)
def get_rates(project: OwnedProject, db: DbSession) -> RateOverridesRead:
    return _rate_rows(db, project)


@router.put("/projects/{project_id}/rate-overrides", response_model=RateOverridesRead)
def put_rates(body: RateOverridesPut, project: OwnedProject, db: DbSession) -> RateOverridesRead:
    """Set or clear the project's own rates. Empty figures mean "use the catalogue"."""
    known = set(db.execute(select(Material.id)).scalars())
    existing = {
        o.material_id: o
        for o in db.execute(
            select(RateOverrideRow).where(RateOverrideRow.project_id == project.id)
        ).scalars()
    }
    for item in body.overrides:
        if item.material_id not in known:
            db.rollback()
            raise AppError(404, "MATERIAL_NOT_FOUND", "That material is not available")
        row = existing.get(item.material_id)
        empty = (
            item.rate_per_unit_minor is None
            and item.labour_rate_minor is None
            and item.wastage_pct is None
        )
        if empty:
            if row is not None:
                db.delete(row)
            continue
        if row is None:
            row = RateOverrideRow(project_id=project.id, material_id=item.material_id)
            db.add(row)
        row.rate_per_unit_minor = item.rate_per_unit_minor
        row.labour_rate_minor = item.labour_rate_minor
        row.wastage_pct = item.wastage_pct
    db.commit()
    return _rate_rows(db, project)
