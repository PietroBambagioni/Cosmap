from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from worldmap.defaults import new_project_doc
from worldmap.integrity import integrity_issues
from worldmap.schema import ProjectDoc

from conftest import FRAME


def issues(data: dict[str, Any]) -> list[tuple[tuple[str | int, ...], str]]:
    return [(i.loc, i.msg) for i in integrity_issues(ProjectDoc.model_validate(data))]


def test_new_project_is_valid() -> None:
    assert integrity_issues(new_project_doc("New")) == []


def test_fixture_is_valid(doc: dict[str, Any]) -> None:
    assert issues(doc) == []


def test_every_kind_keeps_a_style(doc: dict[str, Any]) -> None:
    # the first style is what an element with none uses
    doc["styles"]["text"] = []
    with pytest.raises(ValidationError):
        ProjectDoc.model_validate(doc)


def test_dotted_link_with_star_markers(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"][3]["overrides"] |= {
        "dash": [0, 6],
        "outline": {"color": "#000000", "width": 1},
        "endMarker": "star",
        "markerColor": "line",
    }
    assert issues(doc) == []


def test_unknown_link_endpoint(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"][3]["target"]["worldId"] = "ghost"
    assert issues(doc) == [(("maps", 0, "elements", 3, "target", "worldId"), "unknown world 'ghost'")]


def test_endpoint_in_wrong_map(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"][3]["target"]["mapId"] = "sub"
    assert issues(doc) == [(("maps", 0, "elements", 3, "target", "mapId"), "world 'w2' is not in map 'sub'")]


def test_self_link(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"][3]["target"]["worldId"] = "w1"
    assert (("maps", 0, "elements", 3, "target"), "a link cannot join a world to itself") in issues(doc)


def test_cross_map_link_may_join_any_two_maps(doc: dict[str, Any]) -> None:
    # a grandchild map linked straight to the root
    doc["maps"][1]["elements"][0]["submapId"] = "deep"
    doc["maps"].append(
        {
            "id": "deep",
            "name": "Deep",
            "parent": {"mapId": "sub", "elementId": "w3", "frame": FRAME},
            "background": {"type": "solid", "color": "#000000"},
            "layers": [{"id": "d-l", "name": "All", "visible": True, "locked": False, "minZoom": None, "maxZoom": None}],
            "elements": [],
        }
    )
    from conftest import link, world

    doc["maps"][2]["elements"] = [world("w4", "d-l"), link("l3", "d-l", ("deep", "w4"), ("root", "w2"))]
    assert issues(doc) == []


def test_link_stored_outside_its_maps(doc: dict[str, Any]) -> None:
    moved = doc["maps"][0]["elements"].pop(3)
    moved["layerId"] = "sub-l"
    doc["maps"][1]["elements"].append(moved)
    assert issues(doc) == [(("maps", 1, "elements", 2), "a link must be stored in the map of one of its ends")]


def test_unknown_metric_and_requirement(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"][3]["costs"] = {"m-gold": 3}
    doc["maps"][0]["elements"][3]["requires"] = ["key", "lockpick"]
    assert issues(doc) == [
        (("maps", 0, "elements", 3, "costs", "m-gold"), "unknown metric 'm-gold'"),
        (("maps", 0, "elements", 3, "requires", 1), "unknown requirement 'lockpick'"),
    ]


def test_views_name_maps_that_exist(doc: dict[str, Any]) -> None:
    view = {"id": "v1", "name": "Inside", "mapId": "sub", "center": {"x": 0, "y": 0}, "span": 200, "caption": ""}
    doc["views"] = [view, view | {"mapId": "gone"}]
    assert issues(doc) == [
        (("views", 1, "id"), "duplicate id 'v1'"),
        (("views", 1, "mapId"), "unknown map 'gone'"),
    ]


def test_duplicate_element_ids_across_maps(doc: dict[str, Any]) -> None:
    doc["maps"][1]["elements"][0]["id"] = "w2"
    doc["maps"][1]["elements"][1]["source"]["worldId"] = "w2"
    found = issues(doc)
    assert (("maps", 1, "elements", 0, "id"), "duplicate element id 'w2'") in found


def test_unknown_layer_and_styles(doc: dict[str, Any]) -> None:
    w1 = doc["maps"][0]["elements"][0]
    w1["layerId"] = "nope"
    w1["styleId"] = "ws-nope"
    w1["label"]["textStyleId"] = "ts-nope"
    assert issues(doc) == [
        (("maps", 0, "elements", 0, "layerId"), "unknown layer 'nope' in this map"),
        (("maps", 0, "elements", 0, "styleId"), "unknown world style 'ws-nope'"),
        (("maps", 0, "elements", 0, "label", "textStyleId"), "unknown text style 'ts-nope'"),
    ]


def test_group_must_be_in_same_map(doc: dict[str, Any]) -> None:
    doc["maps"][1]["elements"][0]["groupId"] = "g1"
    assert issues(doc) == [(("maps", 1, "elements", 0, "groupId"), "must be a group in the same map")]


def test_submap_parent_mismatch(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"][0]["submapId"] = None
    assert issues(doc) == [
        (("maps", 1, "parent", "elementId"), "the opening element does not point to this map"),
    ]


def test_orphan_map(doc: dict[str, Any]) -> None:
    doc["maps"][1]["parent"] = None
    doc["maps"][0]["elements"][0]["submapId"] = None
    doc["maps"][1]["elements"].pop()  # its cross-map link would be reported too
    assert issues(doc) == [(("maps", 1, "parent"), "every map except the root needs a parent")]


def test_parent_cycle(doc: dict[str, Any]) -> None:
    # root -> sub is fine; make root point to sub as its parent
    doc["maps"][0]["parent"] = {"mapId": "sub", "elementId": "w3", "frame": FRAME}
    doc["maps"][1]["elements"][0]["submapId"] = "root"
    found = issues(doc)
    assert (("rootMapId",), "the root map must not have a parent") in found


def test_text_on_link_placement(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"].append(
        {
            "kind": "text",
            "id": "t1",
            "layerId": "root-labels",
            "minZoom": None,
            "maxZoom": None,
            "text": "River",
            "styleId": None,
            "overrides": dict.fromkeys(
                ["fontFamily", "fontSize", "fontWeight", "italic", "letterSpacing", "uppercase", "color", "outline"]
            ),
            "placement": {"type": "link", "linkId": "l2", "offset": 0.5, "dy": -6},
        }
    )
    assert issues(doc) == [(("maps", 0, "elements", 4, "placement", "linkId"), "must be a link in the same map")]


def test_incomplete_defaults(doc: dict[str, Any]) -> None:
    doc["defaults"]["link"]["endWidth"] = None
    assert issues(doc) == [(("defaults", "link", "endWidth"), "required in the project defaults")]


@pytest.mark.parametrize(
    ("path", "value"),
    [
        (("maps", 0, "elements", 3, "costs", "m-days"), -1),
        (("maps", 0, "elements", 3, "overrides", "dash"), [0, 0]),  # no visible dash
        (("maps", 0, "elements", 3, "overrides", "dash"), [-1, 2]),
        (("maps", 0, "elements", 3, "overrides", "markerColor"), "tint"),
        (("maps", 0, "elements", 0, "radius"), 0),
        (("maps", 0, "elements", 0, "minZoom"), 4),  # above maxZoom below
        (("maps", 0, "elements", 0, "lore"), 5),
        (("maps", 0, "background"), {"type": "solid", "color": "red"}),
    ],
)
def test_schema_rejects(doc: dict[str, Any], path: tuple[str | int, ...], value: Any) -> None:
    from pydantic import ValidationError

    target: Any = doc
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    doc["maps"][0]["elements"][0]["maxZoom"] = 2
    with pytest.raises(ValidationError):
        ProjectDoc.model_validate(doc)
