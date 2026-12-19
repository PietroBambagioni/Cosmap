"""HTTP API for projects."""

from __future__ import annotations

import asyncio
from datetime import datetime
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import Field, StringConstraints

from .defaults import new_project_doc
from .integrity import integrity_issues
from .schema import Id, Model, ProjectDoc
from .store import ProjectNotFound, ProjectRow, ProjectStore, RevisionConflict
from .viewer import TemplateError, download_name, render_viewer


class ProjectSummary(Model):
    id: Id
    name: str
    revision: int
    updated_at: datetime


class ProjectOut(Model):
    id: Id
    revision: int
    updated_at: datetime
    doc: ProjectDoc


class CreateProject(Model):
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class UpdateProject(Model):
    base_revision: Annotated[int, Field(ge=0)]
    doc: ProjectDoc


class Conflict(Model):
    detail: str
    current_revision: int


router = APIRouter(prefix="/api")


def get_store(request: Request) -> ProjectStore:
    store: ProjectStore = request.app.state.store
    return store


StoreDep = Annotated[ProjectStore, Depends(get_store)]


def _out(row: ProjectRow) -> ProjectOut:
    return ProjectOut(id=row.id, revision=row.revision, updated_at=row.updated_at, doc=row.doc)


def _check_integrity(doc: ProjectDoc) -> None:
    issues = integrity_issues(doc)
    if issues:
        raise RequestValidationError(
            [
                {"type": "integrity", "loc": ("body", "doc", *issue.loc), "msg": issue.msg, "input": None}
                for issue in issues
            ]
        )


def _not_found(project_id: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"project {project_id!r} not found")


@router.get("/projects")
async def list_projects(store: StoreDep) -> list[ProjectSummary]:
    return [
        ProjectSummary(id=r.id, name=r.name, revision=r.revision, updated_at=r.updated_at)
        for r in await store.list_all()
    ]


@router.post("/projects", status_code=status.HTTP_201_CREATED)
async def create_project(body: CreateProject, store: StoreDep) -> ProjectOut:
    return _out(await store.create(new_project_doc(body.name)))


@router.get("/projects/{project_id}")
async def get_project(project_id: Id, store: StoreDep) -> ProjectOut:
    try:
        return _out(await store.get(project_id))
    except ProjectNotFound:
        raise _not_found(project_id) from None


@router.put(
    "/projects/{project_id}",
    response_model=ProjectOut,
    responses={status.HTTP_409_CONFLICT: {"model": Conflict}},
)
async def update_project(project_id: Id, body: UpdateProject, store: StoreDep) -> ProjectOut | JSONResponse:
    _check_integrity(body.doc)
    try:
        return _out(await store.update(project_id, body.base_revision, body.doc))
    except ProjectNotFound:
        raise _not_found(project_id) from None
    except RevisionConflict as conflict:
        payload = Conflict(detail=str(conflict), current_revision=conflict.current_revision)
        return JSONResponse(payload.model_dump(mode="json"), status_code=status.HTTP_409_CONFLICT)


@router.delete("/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(project_id: Id, store: StoreDep) -> Response:
    try:
        await store.delete(project_id)
    except ProjectNotFound:
        raise _not_found(project_id) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/projects/{project_id}/viewer.html", response_class=HTMLResponse)
async def export_viewer(project_id: Id, request: Request, store: StoreDep) -> HTMLResponse:
    """The project as one self-contained HTML file that explores it offline (opens from file://)."""
    template_path: Path | None = request.app.state.viewer_template
    try:
        row = await store.get(project_id)
    except ProjectNotFound:
        raise _not_found(project_id) from None
    if template_path is None or not template_path.is_file():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "viewer template not built: run `npm run build:viewer` in frontend/",
        )
    template = await asyncio.to_thread(template_path.read_text, encoding="utf-8")
    try:
        html = render_viewer(template, row.doc)
    except TemplateError as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from None
    filename = download_name(row.doc.name)
    return HTMLResponse(html, headers={"Content-Disposition": f'attachment; filename="{filename}"'})
