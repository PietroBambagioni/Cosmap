from __future__ import annotations

import json
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from conftest import BASE_URL
from worldmap.defaults import new_project_doc
from worldmap.main import REPO_ROOT, create_app
from worldmap.schema import SCHEMA_VERSION
from worldmap.viewer import TOKEN, VIEWER_CSP, TemplateError, download_name, render_viewer, template_schema_version

HEAD = f'<head><meta charset="UTF-8" /><meta name="worldmap-schema-version" content="{SCHEMA_VERSION}" /></head>'
BODY = f'<body><script type="application/json" id="project">{TOKEN}</script></body>'
TEMPLATE = f"<!doctype html><html>{HEAD}{BODY}</html>"
EVIL = '</script><script>alert(1)</script><!-- & \u2028'


@pytest.fixture
def template(tmp_path: Path) -> Path:
    path = tmp_path / "viewer.html"
    path.write_text(TEMPLATE, encoding="utf-8")
    return path


@pytest.fixture
def viewer_client(tmp_path: Path, template: Path) -> Iterator[TestClient]:
    with TestClient(create_app(tmp_path / "test.db", viewer_template=template), base_url=BASE_URL) as client:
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
    ("stale", "found"),
    [
        (TEMPLATE.replace(f'content="{SCHEMA_VERSION}"', f'content="{SCHEMA_VERSION - 1}"'), f"{SCHEMA_VERSION - 1}"),
        (f"<!doctype html><html><head></head>{BODY}</html>", "unknown"),
    ],
)
def test_refuses_a_template_built_for_another_schema(stale: str, found: str) -> None:
    """Its viewer would tell the reader the file is damaged; the author must find out on export instead."""
    with pytest.raises(TemplateError, match=rf"built for .*{found}.*build:viewer"):
        render_viewer(stale, new_project_doc("Test"))


def test_source_template_declares_the_current_schema_version() -> None:
    """A schema bump must update frontend/viewer.html, or every export after the next build is refused."""
    source = (REPO_ROOT / "frontend" / "viewer.html").read_text(encoding="utf-8")
    assert template_schema_version(source) == SCHEMA_VERSION


def test_the_exported_file_may_load_nothing_remote() -> None:
    """A remote image in lore Markdown would tell a third party who reads the file, and when."""
    doc = new_project_doc("Test")
    doc.maps[0].name = "<head>"
    html = render_viewer(TEMPLATE, doc)
    head = html.split("</head>", 1)[0]
    assert head.count(f'<meta http-equiv="Content-Security-Policy" content="{VIEWER_CSP}" />') == 1
    # before anything the browser could load or run
    assert html.index("Content-Security-Policy") < html.index("<script")
    assert VIEWER_CSP.startswith("default-src 'none';")
    assert embedded_json(html)["maps"][0]["name"] == "<head>"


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
    template.write_text(TEMPLATE.replace(HEAD, "<head></head>"), encoding="utf-8")
    stale = viewer_client.get(f"/api/projects/{created['id']}/viewer.html")
    assert stale.status_code == 503
    assert "out of date" in stale.json()["detail"] and "build:viewer" in stale.json()["detail"]
    template.unlink()
    response = viewer_client.get(f"/api/projects/{created['id']}/viewer.html")
    assert response.status_code == 503
    assert "build:viewer" in response.json()["detail"]


def test_endpoint_without_a_template(client: TestClient) -> None:
    created = client.post("/api/projects", json={"name": "X"}).json()
    assert client.get(f"/api/projects/{created['id']}/viewer.html").status_code == 503
