"""The single-file viewer: a prebuilt HTML template with a project document injected."""

from __future__ import annotations

import re

from .schema import ProjectDoc

TOKEN = "__PROJECT_JSON__"

# JSON inside <script type="application/json"> must never contain "</script" or "<!--";
# escaping these as JSON unicode escapes keeps the text valid JSON with the same value.
_UNSAFE = {"<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029"}
_UNSAFE_RE = re.compile("[<>&\u2028\u2029]")


class TemplateError(ValueError):
    pass


def script_safe_json(doc: ProjectDoc) -> str:
    return _UNSAFE_RE.sub(lambda m: _UNSAFE[m.group(0)], doc.model_dump_json(by_alias=True))


def render_viewer(template: str, doc: ProjectDoc) -> str:
    count = template.count(TOKEN)
    if count != 1:
        raise TemplateError(f"viewer template must contain {TOKEN} exactly once, found {count}")
    return template.replace(TOKEN, script_safe_json(doc))


def download_name(project_name: str) -> str:
    """An ASCII file name for the download, e.g. "The Labyrinth" -> "the-labyrinth.html"."""
    slug = re.sub(r"[^a-z0-9]+", "-", project_name.lower()).strip("-")[:80]
    return f"{slug or 'worldmap'}.html"
