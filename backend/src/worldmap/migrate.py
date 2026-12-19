"""Upgrades of stored project documents to the current schema version.

The store keeps documents as JSON and upgrades them when it reads them, before
validation; the next save writes the current version. Each step takes a
document of one version (camelCase JSON, valid when it was written) to the next.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from .schema import SCHEMA_VERSION

type Json = dict[str, Any]


def _v1_to_v2(doc: Json) -> Json:
    """Link looks gain an outline and a marker color; the defaults keep the old look."""
    doc["defaults"]["link"] |= {"outline": {"color": "#000000", "width": 0}, "markerColor": "line"}
    for style in doc["styles"]["link"]:
        style["look"] |= {"outline": None, "markerColor": None}
    for map_doc in doc["maps"]:
        for element in map_doc["elements"]:
            if element["kind"] == "link":
                element["overrides"] |= {"outline": None, "markerColor": None}
    return doc


def _v2_to_v3(doc: Json) -> Json:
    """Ornaments gain a motif; the ring is what they all were."""
    for map_doc in doc["maps"]:
        for element in map_doc["elements"]:
            if element["kind"] == "ornament":
                element["motif"] = {"type": "ring"}
    return doc


def _v3_to_v4(doc: Json) -> Json:
    """Link looks gain a meander; the default keeps every course as it was drawn."""
    doc["defaults"]["link"]["meander"] = 0
    for style in doc["styles"]["link"]:
        style["look"]["meander"] = None
    for map_doc in doc["maps"]:
        for element in map_doc["elements"]:
            if element["kind"] == "link":
                element["overrides"]["meander"] = None
    return doc


# a submap with nothing in it gets a frame of this radius about the origin
EMPTY_FRAME_RADIUS = 400.0
FRAME_MARGIN = 60.0


def _content_circles(map_doc: Json) -> list[tuple[float, float, float]]:
    """What a map holds, as circles (x, y, r): worlds and ornaments as they are, the rest as points."""
    out: list[tuple[float, float, float]] = []
    for element in map_doc["elements"]:
        match element["kind"]:
            case "world" | "ornament":
                out.append((element["center"]["x"], element["center"]["y"], element["radius"]))
            case "image":
                half = (element["width"] ** 2 + element["height"] ** 2) ** 0.5 / 2
                out.append((element["center"]["x"], element["center"]["y"], half))
            case "region":
                out.extend((n["x"], n["y"], 0.0) for n in element["nodes"])
            case "text":
                placement = element["placement"]
                if placement["type"] == "point":
                    out.append((placement["x"], placement["y"], 0.0))
                elif placement["type"] == "path":
                    out.extend((n["x"], n["y"], 0.0) for n in placement["nodes"])
            case _:
                pass
    return out


def _content_frame(map_doc: Json) -> Json:
    """A circle about everything in the map, with a margin: centered on its bounding box."""
    circles = _content_circles(map_doc)
    if not circles:
        return {"center": {"x": 0.0, "y": 0.0}, "radius": EMPTY_FRAME_RADIUS}
    cx = (min(x - r for x, _, r in circles) + max(x + r for x, _, r in circles)) / 2
    cy = (min(y - r for _, y, r in circles) + max(y + r for _, y, r in circles)) / 2
    reach = max(((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 + r for x, y, r in circles)
    return {"center": {"x": cx, "y": cy}, "radius": reach + FRAME_MARGIN}


def _v4_to_v5(doc: Json) -> Json:
    """Submaps gain a frame, the circle standing for the element that opens them: drawn about what they hold."""
    for map_doc in doc["maps"]:
        if map_doc["parent"] is not None:
            map_doc["parent"]["frame"] = _content_frame(map_doc)
    return doc


_STEPS: dict[int, Callable[[Json], Json]] = {1: _v1_to_v2, 2: _v2_to_v3, 3: _v3_to_v4, 4: _v4_to_v5}


def migrate(doc: Json) -> Json:
    """`doc` upgraded to SCHEMA_VERSION. A version with no step (unknown or current) is left as it is."""
    version = doc.get("schemaVersion")
    while isinstance(version, int) and version < SCHEMA_VERSION and version in _STEPS:
        doc = _STEPS[version](doc)
        version += 1
        doc["schemaVersion"] = version
    return doc
