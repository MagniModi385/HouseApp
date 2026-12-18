"""Design variants, their materials and the quantities they need (plan P6.3 to P6.5)."""

import uuid

from fastapi import APIRouter, Response
from sqlalchemy import func, select

from app.dependencies.auth import DbSession, OwnedProject, OwnedVariant
from app.errors import AppError
from app.models.image import Image
from app.models.material import Material
from app.models.project import Project
from app.models.region import Region
from app.models.variant import MAX_VARIANTS, Assignment, Variant
from app.schemas.variant import (
    AssignmentRead,
    AssignmentsPut,
    AssignmentsResponse,
    VariantCreate,
    VariantPatch,
    VariantRead,
)
from app.services import catalogue
from app.services.quantity import QuantityError
from app.services.sides import ensure_sides
from app.services.variant_quantities import build_quantities
from app.services.versioning import check_and_bump

router = APIRouter(tags=["variants"])


def _read(variant: Variant, count: int) -> VariantRead:
    read = VariantRead.model_validate(variant)
    read.assignment_count = count
    return read


def _counts(db: DbSession, variant_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not variant_ids:
        return {}
    rows = db.execute(
        select(Assignment.variant_id, func.count())
        .where(Assignment.variant_id.in_(variant_ids))
        .group_by(Assignment.variant_id)
    )
    return {variant_id: n for variant_id, n in rows}


def _project_of(db: DbSession, variant: Variant) -> Project:
    return db.get_one(Project, variant.project_id)


# ------------------------------------------------------------------ variants
@router.get("/projects/{project_id}/variants", response_model=list[VariantRead])
def list_variants(project: OwnedProject, db: DbSession) -> list[VariantRead]:
    variants = list(
        db.execute(
            select(Variant).where(Variant.project_id == project.id).order_by(Variant.created_at)
        ).scalars()
    )
    counts = _counts(db, [v.id for v in variants])
    return [_read(v, counts.get(v.id, 0)) for v in variants]


@router.post("/projects/{project_id}/variants", status_code=201, response_model=VariantRead)
def create_variant(body: VariantCreate, project: OwnedProject, db: DbSession) -> VariantRead:
    existing = db.scalar(
        select(func.count()).select_from(Variant).where(Variant.project_id == project.id)
    )
    if existing >= MAX_VARIANTS:
        raise AppError(
            422, "VARIANT_LIMIT", f"A project can hold {MAX_VARIANTS} designs. Delete one first"
        )
    source = None
    if body.copy_from_id:
        source = db.get(Variant, body.copy_from_id)
        if source is None or source.project_id != project.id:
            raise AppError(404, "VARIANT_NOT_FOUND", "Design to copy not found")
    variant = Variant(
        project_id=project.id,
        name=body.name.strip(),
        copied_from_id=source.id if source else None,
    )
    db.add(variant)
    db.flush()
    count = 0
    if source:
        for a in db.execute(select(Assignment).where(Assignment.variant_id == source.id)).scalars():
            db.add(
                Assignment(
                    variant_id=variant.id,
                    region_id=a.region_id,
                    side_id=a.side_id,
                    material_id=a.material_id,
                    options=dict(a.options or {}),
                )
            )
            count += 1
    db.commit()
    db.refresh(variant)
    return _read(variant, count)


@router.patch("/variants/{variant_id}", response_model=VariantRead)
def rename_variant(body: VariantPatch, variant: OwnedVariant, db: DbSession) -> VariantRead:
    variant.name = body.name.strip()
    db.commit()
    db.refresh(variant)
    return _read(variant, _counts(db, [variant.id]).get(variant.id, 0))


@router.delete("/variants/{variant_id}", status_code=204)
def delete_variant(variant: OwnedVariant, db: DbSession) -> Response:
    db.delete(variant)
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ assignments
def _assignments(db: DbSession, variant_id: uuid.UUID) -> list[Assignment]:
    return list(
        db.execute(
            select(Assignment)
            .where(Assignment.variant_id == variant_id)
            .order_by(Assignment.created_at, Assignment.id)
        ).scalars()
    )


def _response(db: DbSession, project: Project, variant: Variant) -> AssignmentsResponse:
    items = _assignments(db, variant.id)
    return AssignmentsResponse(
        project_version=project.version,
        assignments=[
            AssignmentRead(
                id=a.id,
                region_id=a.region_id,
                side_id=a.side_id,
                material_id=a.material_id,
                options=a.options or {},
            )
            for a in items
        ],
        warnings=build_quantities(db, project, variant)["warnings"],
    )


@router.get("/variants/{variant_id}/assignments", response_model=AssignmentsResponse)
def get_assignments(variant: OwnedVariant, db: DbSession) -> AssignmentsResponse:
    return _response(db, _project_of(db, variant), variant)


@router.put("/variants/{variant_id}/assignments", response_model=AssignmentsResponse)
def put_assignments(
    body: AssignmentsPut, variant: OwnedVariant, db: DbSession
) -> AssignmentsResponse:
    project = _project_of(db, variant)
    check_and_bump(project, body.version)

    def refuse(status: int, code: str, message: str) -> AppError:
        db.rollback()  # nothing from a refused save is kept
        return AppError(status, code, message)

    sides = {s.id: s for s in ensure_sides(db, project)}
    image_ids = list(
        db.execute(select(Image.id).where(Image.project_id == project.id)).scalars().all()
    )
    regions = (
        {
            r.id: r
            for r in db.execute(select(Region).where(Region.image_id.in_(image_ids))).scalars()
        }
        if image_ids
        else {}
    )
    materials = {m.id: m for m in db.execute(select(Material)).scalars()}
    existing = {(a.region_id, a.side_id): a for a in _assignments(db, variant.id)}
    seen: set[tuple] = set()
    kept: set[tuple] = set()

    for item in body.assignments:
        if (item.region_id is None) == (item.side_id is None):
            raise refuse(
                422, "ASSIGNMENT_TARGET_INVALID", "Give either a part of the photo or a side"
            )
        key = (item.region_id, item.side_id)
        if key in seen:
            raise refuse(422, "ASSIGNMENT_DUPLICATE", "A part can have only one material")
        seen.add(key)

        material = materials.get(item.material_id)
        if material is None or not material.active:
            raise refuse(404, "MATERIAL_NOT_FOUND", "That material is not available")
        if item.region_id is not None:
            region = regions.get(item.region_id)
            if region is None:
                raise refuse(404, "REGION_NOT_FOUND", "That part does not exist in this project")
            label = region.label
        else:
            side = sides.get(item.side_id)
            if side is None:
                raise refuse(404, "SIDE_NOT_FOUND", "That side of the house does not exist")
            if side.mode != "manual":
                raise refuse(
                    422, "SIDE_NOT_MANUAL", "Pick a material on the photo, or type this side's size"
                )
            label = "wall"
        if label not in (material.applicable_labels or []):
            raise refuse(
                422,
                "MATERIAL_NOT_APPLICABLE",
                f"{material.name} can't be used on this part ({label.replace('_', ' ')})",
            )
        try:
            options = catalogue.normalize_options(material, item.options)
        except QuantityError as exc:
            raise refuse(422, exc.code, exc.message) from exc

        row = existing.get(key)
        if row is None:
            row = Assignment(variant_id=variant.id, region_id=item.region_id, side_id=item.side_id)
            db.add(row)
        row.material_id = material.id
        row.options = options
        kept.add(key)

    for key, row in existing.items():
        if key not in kept:
            db.delete(row)
    db.commit()
    return _response(db, project, variant)


# ------------------------------------------------------------------ quantities
@router.get("/variants/{variant_id}/quantities")
def get_quantities(variant: OwnedVariant, db: DbSession) -> dict:
    return build_quantities(db, _project_of(db, variant), variant)
