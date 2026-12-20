"""Upgrades of stored project documents to the current schema version.

The store keeps documents as JSON and upgrades them when it reads them, before
validation; the next save writes the current version. Each step takes a
document of one version (camelCase JSON, valid when it was written) to the next.
"""

from __future__ import annotations

import itertools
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


# the empty style put first in a kind where no style looks like the defaults: (id, name)
_FIRST_STYLES = {"world": ("ws-plain", "Plain"), "link": ("ls-plain", "Plain"), "text": ("ts-name", "Name")}


def _v5_to_v6(doc: Json) -> Json:
    """Elements with no style use the first style of their kind, no longer the project defaults as they are.

    So that nothing changes look, the first style that looks just like the defaults moves to the top of its list;
    where none does, an empty style, which takes every field from the defaults, is put there.
    """
    for kind, (style_id, name) in _FIRST_STYLES.items():
        base = doc["defaults"][kind]
        styles = doc["styles"][kind]
        twin = next((s for s in styles if base | {k: v for k, v in s["look"].items() if v is not None} == base), None)
        if twin is None:
            taken = {s["id"] for s in styles}
            candidates = itertools.chain([style_id], (f"{style_id}-{n}" for n in itertools.count(2)))
            unique = next(i for i in candidates if i not in taken)
            twin = {"id": unique, "name": name, "look": dict.fromkeys(base)}
        else:
            styles.remove(twin)
        styles.insert(0, twin)
    return doc


def _v6_to_v7(doc: Json) -> Json:
    """Projects gain saved views, the tour; there are none yet."""
    doc["views"] = []
    return doc


def _v7_to_v8(doc: Json) -> Json:
    """Links gain a flow, worlds a pulse and ornaments a spin: the defaults keep everything still."""
    doc["defaults"]["link"]["flow"] = 0
    doc["defaults"]["world"]["pulse"] = 0
    for style in doc["styles"]["link"]:
        style["look"]["flow"] = None
    for style in doc["styles"]["world"]:
        style["look"]["pulse"] = None
    for map_doc in doc["maps"]:
        for element in map_doc["elements"]:
            if element["kind"] == "link":
                element["overrides"]["flow"] = None
            elif element["kind"] == "world":
                element["overrides"]["pulse"] = None
            elif element["kind"] == "ornament":
                element["spin"] = 0
    return doc


_STEPS: dict[int, Callable[[Json], Json]] = {
    1: _v1_to_v2,
    2: _v2_to_v3,
    3: _v3_to_v4,
    4: _v4_to_v5,
    5: _v5_to_v6,
    6: _v6_to_v7,
    7: _v7_to_v8,
}


def migrate(doc: Json) -> Json:
    """`doc` upgraded to SCHEMA_VERSION. A version with no step (unknown or current) is left as it is."""
    version = doc.get("schemaVersion")
    while isinstance(version, int) and version < SCHEMA_VERSION and version in _STEPS:
        doc = _STEPS[version](doc)
        version += 1
        doc["schemaVersion"] = version
    return doc
