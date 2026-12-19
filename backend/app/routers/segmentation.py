"""Click-to-outline (plan P5.2): the user clicks a part and the segmentation service suggests
an outline."""

from typing import Annotated

from fastapi import APIRouter, Depends
from shapely.geometry import Polygon, box

from app.ai.segmenter import (
    SegmenterClient,
    SegmenterRefused,
    SegmenterUnavailable,
    can_find_parts,
    is_available,
    segmenter_dependency,
)
from app.dependencies.auth import CurrentUser, OwnedImage
from app.errors import AppError
from app.schemas.segmentation import (
    FindPartsOut,
    FoundPartOut,
    SegmentationStatus,
    SegmentPointIn,
    SegmentPointOut,
)
from app.services import geometry_service as geo
from app.services import measurement as m
from app.storage import Storage, get_storage

router = APIRouter(tags=["segmentation"])
SegmenterDep = Annotated[SegmenterClient | None, Depends(segmenter_dependency)]
StorageDep = Annotated[Storage, Depends(get_storage)]


def _clip_to_photo(points: list[list[float]], w: int, h: int) -> list[list[float]]:
    """The part of the outline that lies inside the photo (a service may overshoot the edge)."""
    if len(points) < 3:
        return []
    shape = Polygon(points).buffer(0).intersection(box(0, 0, w, h))
    if shape.is_empty:
        return []
    if shape.geom_type != "Polygon":
        parts = [g for g in getattr(shape, "geoms", []) if g.geom_type == "Polygon"]
        if not parts:
            return []
        shape = max(parts, key=lambda g: g.area)
    return [[float(x), float(y)] for x, y in list(shape.exterior.coords)[:-1]]


def _unavailable() -> AppError:
    return AppError(
        503, "DETECTION_UNAVAILABLE", "Automatic outlining is unavailable. Draw the parts by hand"
    )


@router.get("/segmentation/status", response_model=SegmentationStatus)
def status(_: CurrentUser, segmenter: SegmenterDep) -> SegmentationStatus:
    return SegmentationStatus(
        configured=segmenter is not None,
        available=is_available(segmenter),
        find_parts=can_find_parts(segmenter),
    )


# the kinds of part the finder may suggest: all are outline kinds the editor knows
FINDABLE = {
    "wall",
    "window",
    "door",
    "balcony",
    "pillar",
    "railing",
    "gate",
    "parapet",
    "roof_edge",
}


@router.post("/images/{image_id}/find-parts", response_model=FindPartsOut)
def find_parts(image: OwnedImage, segmenter: SegmenterDep, storage: StorageDep) -> FindPartsOut:
    """Suggest the walls, windows, doors... of the house in this photo. Nothing is saved: the user
    looks at the suggestions and adds the ones they want."""
    if image.status == "rejected":
        raise AppError(409, "IMAGE_REJECTED", "This photo cannot be used")
    if segmenter is None:
        raise _unavailable()
    jpeg = storage.get_bytes(image.working_key)
    try:
        found = segmenter.find_parts(jpeg)
    except SegmenterUnavailable as exc:
        raise _unavailable() from exc
    except SegmenterRefused as exc:
        raise AppError(422, "SEGMENT_REFUSED", "This photo could not be used") from exc

    parts: list[FoundPartOut] = []
    for part in found.parts:
        if part.label not in FINDABLE:
            continue
        try:
            if part.geometry == "polyline":
                # a line that runs a little past the edge of the photo is pulled back to it
                line = [
                    [min(max(float(x), 0.0), image.width), min(max(float(y), 0.0), image.height)]
                    for x, y in part.polygon
                ]
                points = geo.clean_outline("polyline", line, image.width, image.height)
            else:
                clipped = _clip_to_photo(part.polygon, image.width, image.height)
                points = geo.clean_outline("polygon", clipped, image.width, image.height)
        except m.GeometryError:
            continue
        parts.append(
            FoundPartOut(
                label=part.label,
                points=points,
                score=part.score,
                confidence="likely" if part.confidence == "likely" else "check",
                note=part.note,
                geometry_type=part.geometry,
            )
        )
    return FindPartsOut(parts=parts, seconds=found.seconds, engine=found.engine)


@router.post("/images/{image_id}/segment-point", response_model=SegmentPointOut)
def segment_point(
    body: SegmentPointIn, image: OwnedImage, segmenter: SegmenterDep, storage: StorageDep
) -> SegmentPointOut:
    if image.status == "rejected":
        raise AppError(409, "IMAGE_REJECTED", "This photo cannot be used")
    for click in body.points:
        if not (0 <= click.x <= image.width and 0 <= click.y <= image.height):
            raise AppError(422, "SEGMENT_OUT_OF_IMAGE", "That click is outside the photo")
    if body.box is not None:
        x0, y0, x1, y1 = body.box
        if not (0 <= x0 < x1 <= image.width and 0 <= y0 < y1 <= image.height):
            raise AppError(422, "SEGMENT_OUT_OF_IMAGE", "That box is outside the photo")
        if (x1 - x0) * (y1 - y0) < 16:
            raise AppError(422, "SEGMENT_BOX_TOO_SMALL", "Draw a bigger box around the part")
    if segmenter is None:
        raise _unavailable()
    jpeg = storage.get_bytes(image.working_key)
    prompt: dict = {"points": [{"x": c.x, "y": c.y, "label": c.label} for c in body.points]}
    if body.box is not None:
        prompt["box"] = list(body.box)
    try:
        (result,) = segmenter.segment(jpeg, [prompt])
    except SegmenterUnavailable as exc:
        raise _unavailable() from exc
    except SegmenterRefused as exc:
        raise AppError(422, "SEGMENT_REFUSED", "That click could not be used") from exc

    outlines = []
    for polygon in result.polygons:
        try:
            clipped = _clip_to_photo(polygon, image.width, image.height)
            outlines.append(geo.clean_outline("polygon", clipped, image.width, image.height))
        except m.GeometryError:
            continue
    if not outlines:
        raise AppError(
            422, "SEGMENT_NO_OUTLINE", "No outline could be made there. Try another spot"
        )
    return SegmentPointOut(
        polygon=outlines[0],
        extra_polygons=outlines[1:],
        score=result.score,
        area_frac=result.area_frac,
    )
