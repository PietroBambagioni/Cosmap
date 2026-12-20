import type { APIRequestContext } from '@playwright/test'

/** Minimal element builders for documents posted straight to the API. */
export function worldEl(id: string, layerId: string, x: number, y: number, extra: Record<string, unknown> = {}) {
  return {
    kind: 'world', id, layerId, minZoom: null, maxZoom: null, name: id, center: { x, y }, radius: 30, styleId: null,
    overrides: { fill: null, border: null, glow: null, accent: null, pulse: null }, emblem: null,
    label: { visible: true, variant: 'plain', dx: 0, dy: 48, textStyleId: null }, lore: '', groupId: null, submapId: null,
    ...extra,
  }
}

export function linkEl(id: string, layerId: string, from: [string, string], to: [string, string], extra: Record<string, unknown> = {}) {
  return {
    kind: 'link', id, layerId, minZoom: null, maxZoom: null, name: '', source: { mapId: from[0], worldId: from[1] },
    target: { mapId: to[0], worldId: to[1] }, direction: 'both', sourceHandle: null, targetHandle: null, via: [], styleId: null,
    overrides: { color: null, endColor: null, width: null, endWidth: null, dash: null, glow: null, outline: null, startMarker: null, endMarker: null, markerColor: null, wobble: null, meander: null, opacity: null, flow: null },
    lore: '', costs: {}, requires: [], ...extra,
  }
}

/** Create a project, let `build` edit its default document, save it; returns the project id. */
export async function createProjectWith(
  request: APIRequestContext,
  name: string,
  build: (doc: any, layer: (mapIndex: number, name: string) => string) => void, // eslint-disable-line @typescript-eslint/no-explicit-any
): Promise<string> {
  const created = await (await request.post('/api/projects', { data: { name } })).json()
  const doc = created.doc
  const layer = (mapIndex: number, layerName: string) => doc.maps[mapIndex].layers.find((l: { name: string }) => l.name === layerName).id
  build(doc, layer)
  const res = await request.put(`/api/projects/${created.id}`, { data: { baseRevision: created.revision, doc } })
  if (!res.ok()) throw new Error(`save failed: ${res.status()} ${await res.text()}`)
  return created.id
}

/** A generated project document from the backend (see worldmap/demo.py), maybe changed by `edit`, saved as a new project. */
export async function createGeneratedProject(
  request: APIRequestContext,
  kind: 'demo' | 'perf',
  edit?: (doc: any) => void, // eslint-disable-line @typescript-eslint/no-explicit-any
): Promise<string> {
  const { execFileSync } = await import('node:child_process')
  const json = execFileSync('uv', ['run', 'python', '-m', 'worldmap.demo', '--json', ...(kind === 'perf' ? ['--perf'] : [])], {
    cwd: '../backend',
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf-8',
  })
  const doc = JSON.parse(json)
  edit?.(doc)
  const created = await (await request.post('/api/projects', { data: { name: doc.name } })).json()
  const res = await request.put(`/api/projects/${created.id}`, { data: { baseRevision: created.revision, doc } })
  if (!res.ok()) throw new Error(`save failed: ${res.status()} ${await res.text()}`)
  return created.id
}
