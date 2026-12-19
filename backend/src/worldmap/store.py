"""SQLite persistence: one row per project, the document stored as JSON.

Updates are optimistic: a write names the revision it was based on and fails
with RevisionConflict if another write got there first, so two open tabs never
silently overwrite each other. Documents of an older schema version are
upgraded when read (see migrate.py).
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import aiosqlite

from .migrate import migrate
from .schema import ProjectDoc

_SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    doc TEXT NOT NULL,
    revision INTEGER NOT NULL,
    updated_at TEXT NOT NULL
)
"""


class ProjectNotFound(Exception):
    pass


class RevisionConflict(Exception):
    def __init__(self, current_revision: int) -> None:
        super().__init__(f"project is at revision {current_revision}")
        self.current_revision = current_revision


@dataclass(frozen=True, slots=True)
class ProjectSummaryRow:
    id: str
    name: str
    revision: int
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class ProjectRow:
    id: str
    revision: int
    updated_at: datetime
    doc: ProjectDoc


def _now() -> datetime:
    return datetime.now(UTC)


class ProjectStore:
    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path
        self._conn: aiosqlite.Connection | None = None

    async def open(self) -> None:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = await aiosqlite.connect(self._db_path)
        await self._conn.execute("PRAGMA journal_mode=WAL")
        await self._conn.execute(_SCHEMA)
        await self._conn.commit()

    async def close(self) -> None:
        if self._conn is not None:
            await self._conn.close()
            self._conn = None

    @property
    def _db(self) -> aiosqlite.Connection:
        if self._conn is None:
            raise RuntimeError("ProjectStore is not open")
        return self._conn

    async def list_all(self) -> list[ProjectSummaryRow]:
        async with self._db.execute(
            "SELECT id, name, revision, updated_at FROM projects ORDER BY updated_at DESC"
        ) as cursor:
            rows = await cursor.fetchall()
        return [ProjectSummaryRow(r[0], r[1], r[2], datetime.fromisoformat(r[3])) for r in rows]

    async def create(self, doc: ProjectDoc) -> ProjectRow:
        project_id = uuid.uuid4().hex
        now = _now()
        await self._db.execute(
            "INSERT INTO projects (id, name, doc, revision, updated_at) VALUES (?, ?, ?, 0, ?)",
            (project_id, doc.name, doc.model_dump_json(), now.isoformat()),
        )
        await self._db.commit()
        return ProjectRow(project_id, 0, now, doc)

    async def get(self, project_id: str) -> ProjectRow:
        async with self._db.execute(
            "SELECT revision, updated_at, doc FROM projects WHERE id = ?", (project_id,)
        ) as cursor:
            row = await cursor.fetchone()
        if row is None:
            raise ProjectNotFound(project_id)
        doc = ProjectDoc.model_validate(migrate(json.loads(row[2])))
        return ProjectRow(project_id, row[0], datetime.fromisoformat(row[1]), doc)

    async def update(self, project_id: str, base_revision: int, doc: ProjectDoc) -> ProjectRow:
        now = _now()
        cursor = await self._db.execute(
            "UPDATE projects SET name = ?, doc = ?, revision = revision + 1, updated_at = ? "
            "WHERE id = ? AND revision = ?",
            (doc.name, doc.model_dump_json(), now.isoformat(), project_id, base_revision),
        )
        await self._db.commit()
        if cursor.rowcount == 1:
            return ProjectRow(project_id, base_revision + 1, now, doc)
        async with self._db.execute("SELECT revision FROM projects WHERE id = ?", (project_id,)) as check:
            row = await check.fetchone()
        if row is None:
            raise ProjectNotFound(project_id)
        raise RevisionConflict(row[0])

    async def delete(self, project_id: str) -> None:
        cursor = await self._db.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        await self._db.commit()
        if cursor.rowcount == 0:
            raise ProjectNotFound(project_id)
