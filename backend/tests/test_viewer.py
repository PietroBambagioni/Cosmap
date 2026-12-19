from __future__ import annotations

import json
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from worldmap.defaults import new_project_doc
from worldmap.main import create_app
from worldmap.viewer import TOKEN, TemplateError, download_name, render_viewer

TEMPLATE = f'<!doctype html><html><body><script type="application/json" id="project">{TOKEN}</script></body></html>'
EVIL = '</script><script>alert(1)</script><!-- & \u2028'


@pytest.fixture
def template(tmp_path: Path) -> Path:
    path = tmp_path / "viewer.html"
    path.write_text(TEMPLATE, encoding="utf-8")
    return path


@pytest.fixture
def viewer_client(tmp_path: Path, template: Path) -> Iterator[TestClient]:
    with TestClient(create_app(tmp_path / "test.db", viewer_template=template)) as client:
        yield client


def embedded_json(html: str) -> Any:
    match = re.search(r'<script type="application/json" id="project">(.*?)</script>', html, re.S)
    assert match is not None
    return json.loads(match.group(1))


def test_injects_the_document_without_breaking_out_of_the_script() -> None:
    doc = new_project_doc("Test")
    doc.maps[0].name = EVIL
    html = render_viewer(TEMPLATE, doc)
    # exactly one script element closes: the payload cannot end it early
    assert html.count("</script>") == 1
    assert "<!--" not in html.split('id="project">', 1)[1]
    assert embedded_json(html)["maps"][0]["name"] == EVIL
    assert embedded_json(html)["rootMapId"] == "root"


@pytest.mark.parametrize("bad", ["<html></html>", TEMPLATE + TOKEN])
def test_rejects_templates_without_exactly_one_token(bad: str) -> None:
    with pytest.raises(TemplateError):
        render_viewer(bad, new_project_doc("Test"))


@pytest.mark.parametrize(
    ("name", "expected"),
    [("The Labyrinth", "the-labyrinth.html"), ("  Ünïcode / ../etc  ", "n-code-etc.html"), ("…", "worldmap.html")],
)
def test_download_name(name: str, expected: str) -> None:
    assert download_name(name) == expected


def test_endpoint_serves_an_attachment_with_the_saved_document(viewer_client: TestClient) -> None:
    created = viewer_client.post("/api/projects", json={"name": "My Cosmos"}).json()
    doc = created["doc"]
    doc["maps"][0]["name"] = EVIL
    saved = viewer_client.put(f"/api/projects/{created['id']}", json={"baseRevision": 0, "doc": doc})
    assert saved.status_code == 200
    response = viewer_client.get(f"/api/projects/{created['id']}/viewer.html")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["content-disposition"] == 'attachment; filename="my-cosmos.html"'
    assert embedded_json(response.text)["maps"][0]["name"] == EVIL


def test_endpoint_errors(viewer_client: TestClient, tmp_path: Path, template: Path) -> None:
    assert viewer_client.get("/api/projects/nope/viewer.html").status_code == 404
    created = viewer_client.post("/api/projects", json={"name": "X"}).json()
    template.unlink()
    response = viewer_client.get(f"/api/projects/{created['id']}/viewer.html")
    assert response.status_code == 503
    assert "build:viewer" in response.json()["detail"]


def test_endpoint_without_a_template(client: TestClient) -> None:
    created = client.post("/api/projects", json={"name": "X"}).json()
    assert client.get(f"/api/projects/{created['id']}/viewer.html").status_code == 503
