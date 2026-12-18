"""From the database to a `Scene` for the renderer, and the hash of everything it depends on."""

from __future__ import annotations

import hashlib
import json
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.image import Image
from app.models.material import Material
from app.models.plane import Plane
from app.models.region import Region
from app.models.variant import Assignment, Variant
from app.services.geometry_service import plane_geometry
from app.services.render import RENDERER_VERSION
from app.services.render.engine import PlaneData, RegionData, Scene
from app.services.render.textures import SurfaceSpec, spec_for

RAILING_KINDS = {"glass_railing": "glass", "metal_railing": "metal"}


def _spec_of(material: Material, options: dict) -> SurfaceSpec | None:
    if material.category in RAILING_KINDS:
        colour = options.get("colour_hex") or material.swatch_hex
        return spec_for(
            category="paint",
            texture_key=None,
            swatch_hex=colour,
            options={},
            piece_w_m=None,
            piece_h_m=None,
            tile_sizes=[],
            texture_size_m=None,
            sheet_area_m2=None,
            slug=material.slug,
        )
    return spec_for(
        category=material.category,
        texture_key=material.texture_key,
        swatch_hex=material.swatch_hex,
        options=options,
        piece_w_m=material.piece_w_m,
        piece_h_m=material.piece_h_m,
        tile_sizes=list(material.tile_sizes or []),
        texture_size_m=material.texture_size_m,
        sheet_area_m2=material.sheet_area_m2,
        slug=material.slug,
    )


def build_scene(db: Session, variant: Variant, image: Image) -> tuple[Scene, int]:
    """(scene, number of parts that have a material to draw)."""
    planes = list(db.execute(select(Plane).where(Plane.image_id == image.id)).scalars())
    regions = list(
        db.execute(
            select(Region).where(Region.image_id == image.id).order_by(Region.z_order, Region.id)
        ).scalars()
    )
    assignments = {
        a.region_id: a
        for a in db.execute(select(Assignment).where(Assignment.variant_id == variant.id)).scalars()
        if a.region_id is not None
    }
    materials = {
        m.id: m for m in db.execute(select(Material)).scalars()
    }  # a handful of rows; cheaper than a join per region

    plane_data: dict[str, PlaneData] = {}
    for plane in planes:
        geometry = plane_geometry(plane)
        calibrated = geometry.calibration is not None and plane.scale_x and plane.scale_y
        if calibrated:
            plane_data[str(plane.id)] = PlaneData(
                id=str(plane.id),
                h=geometry.h,
                rect_w=geometry.rect_w,
                rect_h=geometry.rect_h,
                scale_x=float(plane.scale_x),
                scale_y=float(plane.scale_y),
            )

    region_data: list[RegionData] = []
    drawable = 0
    for region in regions:
        assignment = assignments.get(region.id)
        material = materials.get(assignment.material_id) if assignment else None
        spec = _spec_of(material, assignment.options or {}) if material and assignment else None
        railing = RAILING_KINDS.get(material.category) if material else None
        if spec is not None:
            drawable += 1
        attrs = region.attributes or {}
        region_data.append(
            RegionData(
                id=str(region.id),
                label=region.label,
                geometry_type=region.geometry_type,
                points=region.points,
                z_order=region.z_order,
                attributes=attrs,
                plane_id=str(region.plane_id) if region.plane_id else None,
                spec=spec,
                treat_as_opening=bool(attrs.get("treat_as_opening", True)),
                railing_kind=railing,
            )
        )
    return Scene(plane_data, region_data), drawable


def input_hash(scene_json: dict) -> str:
    text = json.dumps(scene_json, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(text.encode()).hexdigest()


def scene_and_hash(
    db: Session, variant: Variant, image: Image, light: str
) -> tuple[Scene, str, int]:
    scene, drawable = build_scene(db, variant, image)
    payload = {
        "renderer": RENDERER_VERSION,
        "light": light,
        "image": [str(image.id), image.working_key, image.width, image.height],
        "planes": {
            p.id: [p.h.round(9).tolist(), p.rect_w, p.rect_h, p.scale_x, p.scale_y]
            for p in scene.planes.values()
        },
        "regions": [
            [
                r.id, r.label, r.geometry_type, r.points, r.z_order, r.attributes, r.plane_id,
                r.spec.as_dict() if r.spec else None, r.railing_kind,
            ]
            for r in scene.regions
        ],
    }  # fmt: skip
    return scene, input_hash(payload), drawable


def new_render_key(
    project_id: uuid.UUID, variant_id: uuid.UUID, image_id: uuid.UUID, h: str
) -> str:
    return f"renders/{project_id}/{variant_id}/{image_id}-{h[:16]}.jpg"
