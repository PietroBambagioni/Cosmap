from __future__ import annotations

import base64
from typing import Any

from fastapi.testclient import TestClient


def create(client: TestClient, name: str = "Cosmos") -> dict[str, Any]:
    response = client.post("/api/projects", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def test_create_get_list(client: TestClient) -> None:
    created = create(client)
    assert created["revision"] == 0
    assert created["doc"]["name"] == "Cosmos"
    assert created["doc"]["maps"][0]["layers"][0]["name"] == "Background"

    fetched = client.get(f"/api/projects/{created['id']}").json()
    assert fetched == created

    listed = client.get("/api/projects").json()
    assert [p["id"] for p in listed] == [created["id"]]
    assert listed[0]["name"] == "Cosmos"


def test_update_bumps_revision(client: TestClient, doc: dict[str, Any]) -> None:
    created = create(client)
    response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 200, response.text
    assert response.json()["revision"] == 1
    fetched = client.get(f"/api/projects/{created['id']}").json()
    assert fetched["doc"] == doc
    assert client.get("/api/projects").json()[0]["name"] == "Test"


def test_stale_revision_conflicts(client: TestClient, doc: dict[str, Any]) -> None:
    created = create(client)
    assert client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc}).status_code == 200
    response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 409
    assert response.json()["currentRevision"] == 1
    assert client.get(f"/api/projects/{created['id']}").json()["revision"] == 1


def test_update_unknown_project(client: TestClient, doc: dict[str, Any]) -> None:
    response = client.put("/api/projects/nope", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 404


def test_integrity_error_reports_path(client: TestClient, doc: dict[str, Any]) -> None:
    created = create(client)
    doc["maps"][0]["elements"][3]["target"]["worldId"] = "ghost"
    response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "doc", "maps", 0, "elements", 3, "target", "worldId"]
    assert error["msg"] == "unknown world 'ghost'"
    assert client.get(f"/api/projects/{created['id']}").json()["revision"] == 0


def test_schema_error_is_422(client: TestClient, doc: dict[str, Any]) -> None:
    created = create(client)
    doc["maps"][0]["elements"][3]["costs"]["m-days"] = -5
    response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "m-days"


def image(href: str) -> dict[str, Any]:
    return {
        "kind": "image",
        "id": "i1",
        "layerId": "root-worlds",
        "minZoom": None,
        "maxZoom": None,
        "href": href,
        "center": {"x": 0, "y": 0},
        "width": 200,
        "height": 100,
        "rotation": 15,
        "opacity": 1,
    }


def test_image_keeps_its_svg_and_takes_nothing_else(client: TestClient, doc: dict[str, Any]) -> None:
    created = create(client)
    svg = "data:image/svg+xml;base64," + base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg"/>').decode()
    doc["maps"][0]["elements"].append(image(svg))
    response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 200, response.text
    assert response.json()["doc"]["maps"][0]["elements"][-1]["href"] == svg

    too_big = "data:image/svg+xml;base64," + "A" * 1_400_000
    for href in ["javascript:alert(1)", "data:text/html;base64,PGI+", "https://example.com/a.svg", "data:image/svg+xml,<svg/>", too_big]:
        doc["maps"][0]["elements"][-1] = image(href)
        response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 1, "doc": doc})
        assert response.status_code == 422, href[:40]


def test_ornament_motifs_are_checked(client: TestClient, doc: dict[str, Any]) -> None:
    created = create(client)
    gold = {"type": "solid", "color": "#f2c45a"}
    base = {
        "kind": "ornament", "id": "o1", "layerId": "root-worlds", "minZoom": None, "maxZoom": None,
        "center": {"x": 0, "y": 0}, "radius": 100, "startAngle": 0, "endAngle": 360,
        "stroke": {"paint": gold, "width": 2, "dash": None, "opacity": 1}, "doubleGap": 0, "glow": None, "ticks": None, "spin": 0,
    }
    motifs = [
        {"type": "sun", "rays": 16, "length": 40, "style": "mixed", "fill": gold},
        {"type": "star", "points": 8, "inner": 0.4, "shade": 0.4, "rotation": 0, "fill": gold},
        {"type": "moon", "phase": 0.3, "rotation": 90, "fill": gold},
        {"type": "orbit", "beads": 8, "size": 6, "fill": gold},
        {"type": "asteroids", "rocks": 60, "size": 6, "spread": 5, "seed": 1, "fill": gold},
        {"type": "radiant", "rays": 24, "length": 30, "style": "straight", "fill": gold},
    ]
    doc["maps"][0]["elements"] += [base | {"id": f"o{i}", "motif": m} for i, m in enumerate(motifs)]
    response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert response.status_code == 200, response.text

    bad_motifs = [
        motifs[0] | {"rays": 2},
        motifs[0] | {"style": "wavy"},
        motifs[1] | {"inner": 1},
        motifs[2] | {"phase": 0},
        motifs[4] | {"rocks": 401},
        motifs[4] | {"seed": -1},
        motifs[5] | {"rays": 97},
        {"type": "comet"},
    ]
    for bad in bad_motifs:
        doc["maps"][0]["elements"][-1]["motif"] = bad
        response = client.put(f"/api/projects/{created['id']}", json={"baseRevision": 1, "doc": doc})
        assert response.status_code == 422, bad


def test_delete(client: TestClient) -> None:
    created = create(client)
    assert client.delete(f"/api/projects/{created['id']}").status_code == 204
    assert client.get(f"/api/projects/{created['id']}").status_code == 404
    assert client.delete(f"/api/projects/{created['id']}").status_code == 404


def test_create_rejects_empty_name(client: TestClient) -> None:
    assert client.post("/api/projects", json={"name": ""}).status_code == 422
