"""Walls, outlines, sides and measurements (plan P5.3 to P5.8)."""

import uuid

from fastapi import APIRouter
from sqlalchemy import select

from app.dependencies.auth import DbSession, OwnedImage, OwnedProject
from app.errors import AppError
from app.models.plane import Plane
from app.models.project import Project
from app.models.region import Region
from app.schemas.geometry import (
    PlaneRead,
    PlanesPut,
    PlanesResponse,
    RegionRead,
    RegionsPut,
    RegionsResponse,
    SideUpdate,
)
from app.schemas.image import SideRead
from app.services import geometry_service as geo
from app.services import measurement as m
from app.services.project_measurements import build_measurements
from app.services.region_rules import geometry_type_for, normalize_attributes
from app.services.sides import ensure_sides
from app.services.versioning import check_and_bump

router = APIRouter(tags=["geometry"])


def _fail(db: DbSession, exc: m.GeometryError, status: int = 422) -> AppError:
    db.rollback()  # nothing from a refused save is kept
    return AppError(status, exc.code, exc.message)


def _project_of(db: DbSession, image) -> Project:
    return db.get_one(Project, image.project_id)


def _plane_read(plane: Plane, side_names: dict) -> PlaneRead:
    corners = [tuple(c) for c in plane.corners]
    return PlaneRead(
        id=plane.id,
        image_id=plane.image_id,
        side=side_names.get(plane.side_id),
        name=plane.name,
        corners=plane.corners,
        calibration=plane.calibration,
        status=plane.status,
        scale_x=plane.scale_x,
        scale_y=plane.scale_y,
        uncertainty_x=plane.uncertainty_x,
        uncertainty_y=plane.uncertainty_y,
        rect_w=plane.rect_w,
        rect_h=plane.rect_h,
        oblique=m.is_oblique(corners),
    )


def _planes(db: DbSession, image_id: uuid.UUID) -> list[Plane]:
    return list(
        db.execute(
            select(Plane).where(Plane.image_id == image_id).order_by(Plane.created_at, Plane.id)
        )
        .scalars()
        .all()
    )


def _planes_response(db: DbSession, project: Project, image_id: uuid.UUID) -> PlanesResponse:
    names = {s.id: s.name for s in ensure_sides(db, project)}
    return PlanesResponse(
        project_version=project.version,
        planes=[_plane_read(p, names) for p in _planes(db, image_id)],
    )


def _regions(db: DbSession, image_id: uuid.UUID) -> list[Region]:
    return list(
        db.execute(
            select(Region)
            .where(Region.image_id == image_id)
            .order_by(Region.z_order, Region.created_at)
        )
        .scalars()
        .all()
    )


# ------------------------------------------------------------------ planes
@router.get("/images/{image_id}/planes", response_model=PlanesResponse)
def get_planes(image: OwnedImage, db: DbSession) -> PlanesResponse:
    return _planes_response(db, _project_of(db, image), image.id)


@router.put("/images/{image_id}/planes", response_model=PlanesResponse)
def put_planes(body: PlanesPut, image: OwnedImage, db: DbSession) -> PlanesResponse:
    project = _project_of(db, image)
    check_and_bump(project, body.version)
    sides = {s.name: s for s in ensure_sides(db, project)}
    existing = {p.id: p for p in _planes(db, image.id)}
    kept: set[uuid.UUID] = set()

    for item in body.planes:
        try:
            corners = m.validate_plane_corners(item.corners, image.width, image.height)
        except m.GeometryError as exc:
            raise _fail(db, exc) from exc
        plane = existing.get(item.id) if item.id else None
        if item.id and plane is None and db.get(Plane, item.id) is not None:
            db.rollback()  # an id that belongs to a wall in some other photo
            raise AppError(404, "PLANE_NOT_FOUND", "That wall does not exist")
        if plane is None:
            plane = Plane(
                id=item.id or uuid.uuid4(),
                image_id=image.id,
                name=item.name,
                corners=[],
                rect_w=0,
                rect_h=0,
            )
            db.add(plane)
        plane.name = item.name
        if item.side:
            if item.side not in sides:
                db.rollback()
                raise AppError(404, "SIDE_NOT_FOUND", "That side of the house does not exist")
            plane.side_id = sides[item.side].id
        else:
            plane.side_id = image.side_id
        spec = item.calibration.model_dump(mode="json") if item.calibration else None
        try:
            geo.fill_plane(plane, corners, spec)
        except m.GeometryError as exc:
            raise _fail(db, exc) from exc
        kept.add(plane.id)

    for plane_id, plane in existing.items():
        if plane_id not in kept:
            db.delete(plane)
    db.flush()

    # outlines that sit on no wall yet join the wall they overlap most
    current = _planes(db, image.id)
    for region in _regions(db, image.id):
        if region.plane_id is None:
            region.plane_id = geo.assign_plane(
                region.geometry_type, region.points, current, region.label
            )
    db.commit()
    return _planes_response(db, project, image.id)


# ------------------------------------------------------------------ regions
def _region_read(region: Region) -> RegionRead:
    return RegionRead(
        id=region.id,
        image_id=region.image_id,
        plane_id=region.plane_id,
        label=region.label,
        geometry_type=region.geometry_type,
        points=region.points,
        z_order=region.z_order,
        source=region.source,
        attributes=region.attributes or {},
    )


@router.get("/images/{image_id}/regions", response_model=RegionsResponse)
def get_regions(image: OwnedImage, db: DbSession) -> RegionsResponse:
    project = _project_of(db, image)
    return RegionsResponse(
        project_version=project.version,
        regions=[_region_read(r) for r in _regions(db, image.id)],
    )


@router.put("/images/{image_id}/regions", response_model=RegionsResponse)
def put_regions(body: RegionsPut, image: OwnedImage, db: DbSession) -> RegionsResponse:
    project = _project_of(db, image)
    check_and_bump(project, body.version)
    planes = _planes(db, image.id)
    plane_ids = {p.id for p in planes}
    existing = {r.id: r for r in _regions(db, image.id)}
    kept: set[uuid.UUID] = set()

    for item in body.regions:
        geometry_type = geometry_type_for(item.label)
        try:
            points = geo.clean_outline(geometry_type, item.points, image.width, image.height)
            attributes = normalize_attributes(item.label, item.attributes)
        except m.GeometryError as exc:
            raise _fail(db, exc) from exc

        region = existing.get(item.id) if item.id else None
        if item.id and region is None:
            if db.get(Region, item.id) is not None:  # an id from some other photo
                db.rollback()
                raise AppError(404, "REGION_NOT_FOUND", "That outline does not exist")
        if item.plane_id and item.plane_id not in plane_ids:
            db.rollback()
            raise AppError(404, "PLANE_NOT_FOUND", "That wall does not exist")
        plane_id = item.plane_id or geo.assign_plane(geometry_type, points, planes, item.label)

        if region is None:
            region = Region(id=item.id or uuid.uuid4(), image_id=image.id, source=item.source)
            db.add(region)
        elif region.source == "ai" and (region.points != points or region.label != item.label):
            region.source = "ai_edited"
        region.label = item.label
        region.geometry_type = geometry_type
        region.points = points
        region.plane_id = plane_id
        region.z_order = item.z_order
        region.attributes = attributes
        kept.add(region.id)

    for region_id, region in existing.items():
        if region_id not in kept:
            db.delete(region)
    db.commit()
    return RegionsResponse(
        project_version=project.version,
        regions=[_region_read(r) for r in _regions(db, image.id)],
    )


# ------------------------------------------------------------------ sides and measurements
@router.patch("/projects/{project_id}/sides/{side_id}", response_model=SideRead)
def update_side(
    side_id: uuid.UUID, body: SideUpdate, project: OwnedProject, db: DbSession
) -> SideRead:
    sides = ensure_sides(db, project)
    side = next((s for s in sides if s.id == side_id), None)
    if side is None:
        raise AppError(404, "SIDE_NOT_FOUND", "That side of the house does not exist")
    check_and_bump(project, body.version)

    changes = body.model_dump(exclude_unset=True, exclude={"version"})
    mode = changes.get("mode", side.mode)
    if mode == "copy":
        source_id = changes.get("copy_of_side_id", side.copy_of_side_id)
        source = next((s for s in sides if s.id == source_id), None)
        if source is None or source.id == side.id or source.mode == "copy":
            db.rollback()
            raise AppError(
                422, "COPY_INVALID", "Pick another side that has its own photo or sizes to copy"
            )
        side.copy_of_side_id = source.id
    else:
        side.copy_of_side_id = None
    side.mode = mode
    for field in ("manual_width_m", "manual_height_m", "manual_openings_m2"):
        if field in changes:
            setattr(side, field, changes[field])
    db.commit()
    db.refresh(side)
    return SideRead(
        id=side.id,
        name=side.name,
        mode=side.mode,
        image_count=0,
        copy_of_side_id=side.copy_of_side_id,
        manual_width_m=side.manual_width_m,
        manual_height_m=side.manual_height_m,
        manual_openings_m2=side.manual_openings_m2,
        project_version=project.version,
    )


@router.get("/projects/{project_id}/measurements")
def get_measurements(project: OwnedProject, db: DbSession) -> dict:
    result = build_measurements(db, project)
    db.commit()  # ensure_sides may have created the sides of an older project
    return result
