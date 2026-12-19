from __future__ import annotations

from worldmap.demo import demo_project_doc, perf_project_doc
from worldmap.integrity import integrity_issues


def test_demo_project_is_valid_and_has_the_promised_content() -> None:
    doc = demo_project_doc()
    assert integrity_issues(doc) == []
    elements = [e for m in doc.maps for e in m.elements]
    kinds = [e.kind for e in elements]
    assert 55 <= kinds.count("world") <= 70
    assert kinds.count("group") == 5
    assert len(doc.maps) == 3
    assert {"region", "ornament", "text"} <= set(kinds)
    styles = {e.style_id for e in elements if e.kind == "link"}
    assert {"ls-river", "ls-root", "ls-path"} <= styles
    placements = {e.placement.type for e in elements if e.kind == "text"}
    assert placements == {"point", "path", "link"}


def test_demo_is_deterministic() -> None:
    assert demo_project_doc() == demo_project_doc()


def test_perf_project_size() -> None:
    doc = perf_project_doc()
    assert integrity_issues(doc) == []
    kinds = [e.kind for e in doc.maps[0].elements]
    assert (kinds.count("world"), kinds.count("link")) == (1000, 1500)
