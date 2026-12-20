from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from worldmap.defaults import new_project_doc
from worldmap.main import create_app

FRAME: dict[str, Any] = {"center": {"x": 0, "y": 0}, "radius": 400}
# the app refuses any Host but a loopback name, TestClient's default "testserver" included
BASE_URL = "http://127.0.0.1:8765"


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(tmp_path / "test.db"), base_url=BASE_URL) as test_client:
        yield test_client


@pytest.fixture
def doc() -> dict[str, Any]:
    """A fresh project document as JSON, with two worlds, a group and a submap."""
    data = new_project_doc("Test").model_dump(mode="json")
    root = data["maps"][0]
    root["elements"] = [
        world("w1", "root-worlds", group_id="g1", submap_id="sub"),
        world("w2", "root-worlds"),
        group("g1", "root-worlds"),
        link("l1", "root-links", ("root", "w1"), ("root", "w2")),
    ]
    data["maps"].append(
        {
            "id": "sub",
            "name": "Inside w1",
            "parent": {"mapId": "root", "elementId": "w1", "frame": FRAME},
            "background": {"type": "solid", "color": "#000000"},
            "layers": [{"id": "sub-l", "name": "All", "visible": True, "locked": False, "minZoom": None, "maxZoom": None}],
            "elements": [world("w3", "sub-l"), link("l2", "sub-l", ("sub", "w3"), ("root", "w2"))],
        }
    )
    data["requirements"] = [{"id": "key", "name": "Key"}]
    return data


def world(id_: str, layer: str, *, group_id: str | None = None, submap_id: str | None = None) -> dict[str, Any]:
    return {
        "kind": "world",
        "id": id_,
        "layerId": layer,
        "minZoom": None,
        "maxZoom": None,
        "name": id_.upper(),
        "center": {"x": 0, "y": 0},
        "radius": 20,
        "styleId": None,
        "overrides": {"fill": None, "border": None, "glow": None, "accent": None, "pulse": None},
        "emblem": None,
        "label": {"visible": True, "variant": "plain", "dx": 0, "dy": 30, "textStyleId": None},
        "lore": "",
        "groupId": group_id,
        "submapId": submap_id,
    }


def group(id_: str, layer: str) -> dict[str, Any]:
    return {
        "kind": "group",
        "id": id_,
        "layerId": layer,
        "minZoom": None,
        "maxZoom": None,
        "name": "Group",
        "worldStyleId": "ws-verdant",
        "halo": None,
        "label": {
            "visible": True,
            "textStyleId": None,
            "placement": {"type": "point", "x": 0, "y": 0, "rotation": 0},
        },
        "lore": "",
        "submapId": None,
    }


def link(id_: str, layer: str, source: tuple[str, str], target: tuple[str, str]) -> dict[str, Any]:
    empty_look = dict.fromkeys(
        [
            "color",
            "endColor",
            "width",
            "endWidth",
            "dash",
            "glow",
            "outline",
            "startMarker",
            "endMarker",
            "markerColor",
            "wobble",
            "meander",
            "opacity",
            "flow",
        ]
    )
    return {
        "kind": "link",
        "id": id_,
        "layerId": layer,
        "minZoom": None,
        "maxZoom": None,
        "name": "",
        "source": {"mapId": source[0], "worldId": source[1]},
        "target": {"mapId": target[0], "worldId": target[1]},
        "direction": "forward",
        "sourceHandle": None,
        "targetHandle": None,
        "via": [],
        "styleId": None,
        "overrides": empty_look,
        "lore": "",
        "costs": {"m-days": 2},
        "requires": [],
    }
