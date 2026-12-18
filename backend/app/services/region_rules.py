"""What a region may be and what its attributes mean (plan 5.3)."""

from __future__ import annotations

from app.services.measurement import POLYLINE_LABELS, GeometryError

OCCLUDER_KINDS = ("tree", "vehicle", "person", "pole")


def geometry_type_for(label: str) -> str:
    return "polyline" if label in POLYLINE_LABELS else "polygon"


def _bool(attributes: dict, key: str, default: bool) -> bool:
    value = attributes.get(key, default)
    if not isinstance(value, bool):
        raise GeometryError("REGION_INVALID", f"{key} must be yes or no")
    return value


def _number(attributes: dict, key: str, default: float, low: float, high: float) -> float:
    value = attributes.get(key, default)
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise GeometryError("REGION_INVALID", f"{key} must be a number")
    if not (low <= value <= high):
        raise GeometryError("REGION_INVALID", f"{key} must be between {low} and {high}")
    return float(value)


def normalize_attributes(label: str, attributes: dict | None) -> dict:
    """The label's attributes with defaults filled in. Unknown keys are dropped."""
    attrs = attributes or {}
    if label in ("window", "door", "gate"):
        return {"treat_as_opening": _bool(attrs, "treat_as_opening", True)}
    if label == "balcony":
        return {"soffit_depth_m": _number(attrs, "soffit_depth_m", 0.0, 0.0, 10.0)}
    if label == "parapet":
        return {"both_sides": _bool(attrs, "both_sides", False)}
    if label == "compound_wall":
        return {"both_sides": _bool(attrs, "both_sides", True)}
    if label == "pillar":
        shape = attrs.get("shape", "square")
        if shape not in ("square", "round"):
            raise GeometryError("REGION_INVALID", "shape must be square or round")
        faces = _number(attrs, "exposed_faces", 4, 1, 4)
        if faces != int(faces):
            raise GeometryError("REGION_INVALID", "exposed_faces must be a whole number")
        return {"shape": shape, "exposed_faces": int(faces)}
    if label == "railing":
        return {"height_m": _number(attrs, "height_m", 1.0, 0.1, 5.0)}
    if label == "roof_edge":
        return {"fascia_height_m": _number(attrs, "fascia_height_m", 0.3, 0.05, 3.0)}
    if label == "occluder":
        kind = attrs.get("kind", "tree")
        if kind not in OCCLUDER_KINDS:
            raise GeometryError("REGION_INVALID", "kind must be tree, vehicle, person or pole")
        return {"kind": kind}
    return {}
