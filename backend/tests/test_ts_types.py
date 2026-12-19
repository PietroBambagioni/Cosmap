from __future__ import annotations

from pathlib import Path

from worldmap.main import REPO_ROOT, create_app
from worldmap.ts_types import render


def test_frontend_types_are_up_to_date() -> None:
    generated = render(create_app(Path("unused.db")).openapi())
    committed = (REPO_ROOT / "frontend" / "src" / "api" / "types.gen.ts").read_text()
    assert generated == committed, "frontend types are stale: run `npm run gen:types` in frontend/"
