from __future__ import annotations

import copy
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from worldmap.integrity import integrity_issues
from worldmap.migrate import migrate
from worldmap.schema import SCHEMA_VERSION, ProjectDoc


RING: dict[str, Any] = {
    "kind": "ornament", "id": "o1", "layerId": "root-worlds", "minZoom": None, "maxZoom": None,
    "center": {"x": 0, "y": 0}, "radius": 100, "startAngle": 0, "endAngle": 360,
    "stroke": {"paint": {"type": "solid", "color": "#f2c45a"}, "width": 2, "dash": None, "opacity": 1},
    "doubleGap": 0, "glow": None, "ticks": None, "motif": {"type": "ring"}, "spin": 0,
}


def as_v7(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 7, where nothing moved."""
    del doc["defaults"]["link"]["flow"], doc["defaults"]["world"]["pulse"]
    for style in doc["styles"]["link"]:
        del style["look"]["flow"]
    for style in doc["styles"]["world"]:
        del style["look"]["pulse"]
    for map_doc in doc["maps"]:
        for element in map_doc["elements"]:
            # some tests copy an element shallowly, sharing its overrides
            if element["kind"] == "link":
                element["overrides"].pop("flow", None)
            elif element["kind"] == "world":
                element["overrides"].pop("pulse", None)
            elif element["kind"] == "ornament":
                del element["spin"]
    doc["schemaVersion"] = 7
    return doc


def as_v6(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 6, which had no views."""
    doc = as_v7(doc)
    del doc["views"]
    doc["schemaVersion"] = 6
    return doc


def as_v5(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 5, where an element with no style used the defaults: Name was not needed."""
    doc = as_v6(doc)
    doc["styles"]["text"] = [s for s in doc["styles"]["text"] if s["id"] != "ts-name"]
    doc["schemaVersion"] = 5
    return doc


def as_v4(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 4, where submaps had no frame."""
    doc = as_v5(doc)
    for map_doc in doc["maps"]:
        if map_doc["parent"] is not None:
            del map_doc["parent"]["frame"]
    doc["schemaVersion"] = 4
    return doc


def as_v3(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 3, where link looks had no meander."""
    doc = as_v4(doc)
    links = (e for m in doc["maps"] for e in m["elements"] if e["kind"] == "link")
    for look in [doc["defaults"]["link"], *(s["look"] for s in doc["styles"]["link"]), *(e["overrides"] for e in links)]:
        del look["meander"]
    doc["schemaVersion"] = 3
    return doc


def as_v2(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 2, where ornaments had no motif."""
    doc = as_v3(doc)
    for element in (e for m in doc["maps"] for e in m["elements"] if e["kind"] == "ornament"):
        del element["motif"]
    doc["schemaVersion"] = 2
    return doc


def as_v1(doc: dict[str, Any]) -> dict[str, Any]:
    """The same document in schema version 1, where link looks had no outline or marker color."""
    doc = as_v2(doc)
    links = (e for m in doc["maps"] for e in m["elements"] if e["kind"] == "link")
    for look in [doc["defaults"]["link"], *(s["look"] for s in doc["styles"]["link"]), *(e["overrides"] for e in links)]:
        del look["outline"], look["markerColor"]
    doc["schemaVersion"] = 1
    return doc


def test_v1_document_is_upgraded_without_changing_its_look(doc: dict[str, Any]) -> None:
    upgraded = ProjectDoc.model_validate(migrate(as_v1(doc)))
    assert upgraded.schema_version == SCHEMA_VERSION
    link_defaults = upgraded.defaults.link
    assert link_defaults.marker_color == "line"
    assert link_defaults.outline is not None and link_defaults.outline.width == 0
    assert all(s.look.outline is None and s.look.marker_color is None for s in upgraded.styles.link)
    links = [e for m in upgraded.maps for e in m.elements if e.kind == "link"]
    assert links and all(e.overrides.outline is None and e.overrides.marker_color is None for e in links)
    assert integrity_issues(upgraded) == []


def test_v2_ornaments_become_rings(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"].append(copy.deepcopy(RING))
    upgraded = migrate(as_v2(copy.deepcopy(doc)))
    assert upgraded["maps"][0]["elements"][-1] == RING
    assert ProjectDoc.model_validate(upgraded).schema_version == SCHEMA_VERSION


def test_v3_links_keep_their_course(doc: dict[str, Any]) -> None:
    upgraded = migrate(as_v3(copy.deepcopy(doc)))
    assert upgraded["defaults"]["link"]["meander"] == 0
    # a river style of a stored project stays as it was: only new projects get bends by default
    assert all(s["look"]["meander"] is None for s in upgraded["styles"]["link"])
    assert ProjectDoc.model_validate(upgraded).schema_version == SCHEMA_VERSION


def test_v4_submaps_are_framed_about_what_they_hold(doc: dict[str, Any]) -> None:
    sub = doc["maps"][1]
    sub["elements"][0]["center"] = {"x": 100, "y": 0}
    sub["elements"].append({**sub["elements"][0], "id": "w9", "center": {"x": 300, "y": 0}, "radius": 40})
    upgraded = migrate(as_v4(copy.deepcopy(doc)))
    # the box spans 80..340 on x: centered at 210, reaching 130 to the far edge, then the margin
    assert upgraded["maps"][1]["parent"]["frame"] == {"center": {"x": 210, "y": 0}, "radius": 130 + 60}
    assert upgraded["maps"][0]["parent"] is None
    # an empty submap gets a frame about the origin
    sub["elements"] = []
    assert migrate(as_v4(copy.deepcopy(doc)))["maps"][1]["parent"]["frame"] == {"center": {"x": 0, "y": 0}, "radius": 400}
    assert ProjectDoc.model_validate(upgraded).schema_version == SCHEMA_VERSION


def test_v5_styles_that_look_like_the_defaults_come_first(doc: dict[str, Any]) -> None:
    # a starter project: Core and Path already come first, and no text style looks like the defaults
    assert migrate(as_v5(copy.deepcopy(doc))) == doc

    old = as_v5(copy.deepcopy(doc))
    old["styles"]["link"].reverse()  # Root, River, Path
    old["styles"]["world"] = [s for s in old["styles"]["world"] if s["id"] != "ws-core"]
    old["styles"]["world"].append({"id": "ws-plain", "name": "Mine", "look": dict.fromkeys(old["defaults"]["world"])})
    upgraded = migrate(old)
    assert [s["id"] for s in upgraded["styles"]["link"]] == ["ls-path", "ls-root", "ls-river"]
    # the empty world style the user made looks like the defaults: it comes first, and no other is added
    assert [s["id"] for s in upgraded["styles"]["world"]][:2] == ["ws-plain", "ws-verdant"]
    assert len(upgraded["styles"]["world"]) == 6
    assert upgraded["styles"]["text"][0] == {"id": "ts-name", "name": "Name", "look": dict.fromkeys(doc["defaults"]["text"])}
    assert integrity_issues(ProjectDoc.model_validate(upgraded)) == []


def test_v5_style_put_first_gets_an_id_of_its_own(doc: dict[str, Any]) -> None:
    old = as_v5(copy.deepcopy(doc))
    old["styles"]["text"][0]["id"] = "ts-name"  # Title, under the id the new style would take
    upgraded = migrate(old)
    assert [s["id"] for s in upgraded["styles"]["text"]] == ["ts-name-2", "ts-name", "ts-label"]


def test_v5_kind_with_no_style_gets_one(doc: dict[str, Any]) -> None:
    old = as_v5(copy.deepcopy(doc))
    old["styles"]["link"] = []
    for element in (e for m in old["maps"] for e in m["elements"] if e["kind"] == "link"):
        element["styleId"] = None
    upgraded = migrate(old)
    assert [(s["id"], s["name"]) for s in upgraded["styles"]["link"]] == [("ls-plain", "Plain")]
    assert ProjectDoc.model_validate(upgraded).schema_version == SCHEMA_VERSION


def test_v6_gains_an_empty_tour(doc: dict[str, Any]) -> None:
    upgraded = migrate(as_v6(copy.deepcopy(doc)))
    assert upgraded == doc
    assert upgraded["views"] == []


def test_v7_keeps_everything_still(doc: dict[str, Any]) -> None:
    doc["maps"][0]["elements"].append(copy.deepcopy(RING))
    upgraded = migrate(as_v7(copy.deepcopy(doc)))
    assert upgraded == doc
    assert (upgraded["defaults"]["link"]["flow"], upgraded["defaults"]["world"]["pulse"]) == (0, 0)
    assert ProjectDoc.model_validate(upgraded).schema_version == SCHEMA_VERSION


def test_current_document_is_left_as_it_is(doc: dict[str, Any]) -> None:
    assert migrate(copy.deepcopy(doc)) == doc


def test_stored_v1_project_is_served_upgraded_and_saves(client: TestClient, tmp_path: Path, doc: dict[str, Any]) -> None:
    project_id = client.post("/api/projects", json={"name": "Old"}).json()["id"]
    with closing(sqlite3.connect(tmp_path / "test.db")) as db, db:
        db.execute("UPDATE projects SET doc = ? WHERE id = ?", (json.dumps(as_v1(doc)), project_id))

    loaded = client.get(f"/api/projects/{project_id}")
    assert loaded.status_code == 200
    assert loaded.json()["doc"]["schemaVersion"] == SCHEMA_VERSION
    saved = client.put(f"/api/projects/{project_id}", json={"baseRevision": 0, "doc": loaded.json()["doc"]})
    assert saved.status_code == 200
