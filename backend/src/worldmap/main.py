"""App factory and the `worldmap` command."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import RequestResponseEndpoint
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .api import router
from .store import ProjectStore

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DB = Path.home() / ".worldmap" / "worldmap.db"
DEFAULT_STATIC = REPO_ROOT / "frontend" / "dist"
DEFAULT_VIEWER_TEMPLATE = REPO_ROOT / "frontend" / "dist-viewer" / "viewer.html"
# The server binds 127.0.0.1 only, so these are the names a browser can reach it by. Any other Host is a page
# on someone else's domain rebound to 127.0.0.1 (DNS rebinding), which must not read or change projects.
LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"]


def create_app(db_path: Path, static_dir: Path | None = None, viewer_template: Path | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        store = ProjectStore(db_path)
        await store.open()
        app.state.store = store
        try:
            yield
        finally:
            await store.close()

    app = FastAPI(title="Worldmap", lifespan=lifespan, separate_input_output_schemas=False)
    app.state.viewer_template = viewer_template
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=LOOPBACK_HOSTS)

    # added last, so it is the outer one and also covers the host check's 400
    @app.middleware("http")
    async def deny_framing(request: Request, call_next: RequestResponseEndpoint) -> Response:
        """No other site may frame the app and click its buttons for the user (clickjacking)."""
        response = await call_next(request)
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = "frame-ancestors 'none'"
        return response

    app.include_router(router)
    if static_dir is not None and static_dir.is_dir():
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")
    return app


def run() -> None:
    db_path = Path(os.environ.get("WORLDMAP_DB", DEFAULT_DB))
    static_dir = Path(os.environ.get("WORLDMAP_STATIC_DIR", DEFAULT_STATIC))
    if not static_dir.is_dir():
        print(f"warning: {static_dir} not found, serving the API only (run `npm run build` in frontend/)")
    viewer_template = Path(os.environ.get("WORLDMAP_VIEWER_TEMPLATE", DEFAULT_VIEWER_TEMPLATE))
    if not viewer_template.is_file():
        print(f"warning: {viewer_template} not found, viewer export disabled (run `npm run build:viewer` in frontend/)")
    port = int(os.environ.get("WORLDMAP_PORT", "8765"))
    uvicorn.run(create_app(db_path, static_dir, viewer_template), host="127.0.0.1", port=port)
