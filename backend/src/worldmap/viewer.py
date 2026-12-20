"""The single-file viewer: a prebuilt HTML template with a project document injected."""

from __future__ import annotations

import re

from .schema import ProjectDoc

TOKEN = "__PROJECT_JSON__"

# JSON inside <script type="application/json"> must never contain "</script" or "<!--";
# escaping these as JSON unicode escapes keeps the text valid JSON with the same value.
_UNSAFE = {"<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029"}
_UNSAFE_RE = re.compile("[<>&\u2028\u2029]")

# frontend/viewer.html declares the schema its viewer reads, and the build copies the tag into the template.
_SCHEMA_RE = re.compile(r'<meta name="worldmap-schema-version" content="(\d+)"')
_HEAD_RE = re.compile(r"<head(\s[^>]*)?>", re.IGNORECASE)

# The file must load nothing from the network: a remote image in lore Markdown would tell a third party who
# reads which card, and when. The built viewer is one inline script and inline styles with data: fonts.
VIEWER_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:"


class TemplateError(ValueError):
    pass


def script_safe_json(doc: ProjectDoc) -> str:
    return _UNSAFE_RE.sub(lambda m: _UNSAFE[m.group(0)], doc.model_dump_json(by_alias=True))


def template_schema_version(template: str) -> int | None:
    match = _SCHEMA_RE.search(template)
    return int(match.group(1)) if match else None


def render_viewer(template: str, doc: ProjectDoc) -> str:
    count = template.count(TOKEN)
    if count != 1:
        raise TemplateError(f"viewer template must contain {TOKEN} exactly once, found {count}")
    # a viewer built for another schema rejects the document only when a reader opens the file
    built_for = template_schema_version(template)
    if built_for != doc.schema_version:
        found = "an unknown schema version" if built_for is None else f"schema version {built_for}"
        raise TemplateError(
            f"viewer template is out of date (built for {found}, projects are version {doc.schema_version}):"
            " run `npm run build:viewer` in frontend/"
        )
    head = _HEAD_RE.search(template)
    if head is None:
        raise TemplateError("viewer template has no <head>")
    csp = f'<meta http-equiv="Content-Security-Policy" content="{VIEWER_CSP}" />'
    return (template[: head.end()] + csp + template[head.end() :]).replace(TOKEN, script_safe_json(doc))


def download_name(project_name: str) -> str:
    """An ASCII file name for the download, e.g. "The Labyrinth" -> "the-labyrinth.html"."""
    slug = re.sub(r"[^a-z0-9]+", "-", project_name.lower()).strip("-")[:80]
    return f"{slug or 'worldmap'}.html"
