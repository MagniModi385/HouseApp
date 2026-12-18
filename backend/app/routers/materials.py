"""The material catalogue (plan P6.2). Anyone signed in may read; only an admin may change it."""

import uuid

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.dependencies.auth import AdminUser, CurrentUser, DbSession
from app.errors import AppError
from app.models.material import Material
from app.schemas.material import (
    MaterialCreate,
    MaterialPatch,
    MaterialRead,
    valid_labels,
)
from app.services.catalogue import CATEGORIES

router = APIRouter(prefix="/materials", tags=["materials"])


def _read(material: Material) -> MaterialRead:
    read = MaterialRead.model_validate(material)
    read.is_sample = material.rates_source.startswith("sample")
    return read


def _labels_or_422(labels: list[str]) -> None:
    try:
        valid_labels(labels)
    except ValueError as exc:
        raise AppError(422, "MATERIAL_INVALID", str(exc)) from exc


def _check_accessories(db: DbSession, slugs: list[str]) -> None:
    if not slugs:
        return
    have = set(db.execute(select(Material.slug).where(Material.slug.in_(slugs))).scalars())
    missing = [s for s in slugs if s not in have]
    if missing:
        raise AppError(422, "MATERIAL_INVALID", f"Unknown accessories: {', '.join(missing)}")


@router.get("", response_model=list[MaterialRead])
def list_materials(
    _: CurrentUser,
    db: DbSession,
    category: str | None = Query(default=None, max_length=24),
    label: str | None = Query(default=None, max_length=24),
    include_inactive: bool = False,
) -> list[MaterialRead]:
    stmt = select(Material).order_by(Material.category, Material.name)
    if category:
        stmt = stmt.where(Material.category == category)
    else:
        stmt = stmt.where(Material.category.in_(CATEGORIES))  # accessories are bought for you
    if label:
        stmt = stmt.where(Material.applicable_labels.contains([label]))
    if not include_inactive:
        stmt = stmt.where(Material.active.is_(True))
    return [_read(m) for m in db.execute(stmt).scalars()]


@router.post("", status_code=201, response_model=MaterialRead)
def create_material(body: MaterialCreate, _: AdminUser, db: DbSession) -> MaterialRead:
    if db.execute(select(Material.id).where(Material.slug == body.slug)).first():
        raise AppError(409, "MATERIAL_EXISTS", "A material with this id already exists")
    _labels_or_422(body.applicable_labels)
    _check_accessories(db, body.accessories)
    material = Material(**body.model_dump())
    db.add(material)
    db.commit()
    db.refresh(material)
    return _read(material)


@router.patch("/{material_id}", response_model=MaterialRead)
def update_material(
    material_id: uuid.UUID, body: MaterialPatch, _: AdminUser, db: DbSession
) -> MaterialRead:
    material = db.get(Material, material_id)
    if material is None:
        raise AppError(404, "MATERIAL_NOT_FOUND", "That material does not exist")
    changes = body.model_dump(exclude_unset=True)
    if "applicable_labels" in changes and changes["applicable_labels"] is not None:
        _labels_or_422(changes["applicable_labels"])
    if changes.get("accessories"):
        _check_accessories(db, changes["accessories"])
    for key, value in changes.items():
        if value is None and key not in (
            "maintenance",
            "suitability",
            "weight_kg_m2",
            "swatch_hex",
        ):
            continue  # null means "leave as it is" for the required fields
        setattr(material, key, value)
    # a rate edit is dated, so the screen can show how old the rates are
    if {"rate_per_unit_minor", "pack_sizes", "labour_rate_minor"} & changes.keys():
        from datetime import UTC, datetime

        material.rates_updated_at = datetime.now(UTC)
        if "rates_source" not in changes:
            material.rates_source = "admin"
    db.commit()
    db.refresh(material)
    return _read(material)
