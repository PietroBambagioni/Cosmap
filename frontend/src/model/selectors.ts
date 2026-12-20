import type { MapDoc, MapElement, ProjectDoc, World } from './types'

export function getMap(doc: ProjectDoc, mapId: string): MapDoc | undefined {
  return doc.maps.find((m) => m.id === mapId)
}

export interface Located<E extends MapElement = MapElement> {
  map: MapDoc
  element: E
  index: number
}

export function findElement(doc: ProjectDoc, id: string): Located | undefined {
  for (const map of doc.maps) {
    const index = map.elements.findIndex((e) => e.id === id)
    if (index >= 0) return { map, element: map.elements[index]!, index }
  }
  return undefined
}

export function findWorld(doc: ProjectDoc, id: string): Located<World> | undefined {
  const found = findElement(doc, id)
  return found?.element.kind === 'world' ? (found as Located<World>) : undefined
}

/** Every map reachable from the root, parents before their submaps, each with its depth (the root's is 0). */
export function mapTree(doc: ProjectDoc): { map: MapDoc; depth: number }[] {
  const children = new Map<string, MapDoc[]>()
  for (const map of doc.maps) {
    if (!map.parent) continue
    const list = children.get(map.parent.mapId)
    if (list) list.push(map)
    else children.set(map.parent.mapId, [map])
  }
  const out: { map: MapDoc; depth: number }[] = []
  const seen = new Set<string>()
  const visit = (map: MapDoc, depth: number) => {
    // a broken document could hold a cycle; the server refuses one, but don't loop on it
    if (seen.has(map.id)) return
    seen.add(map.id)
    out.push({ map, depth })
    for (const child of children.get(map.id) ?? []) visit(child, depth + 1)
  }
  const root = getMap(doc, doc.rootMapId)
  if (root) visit(root, 0)
  return out
}

/** The chain of maps from the root down to `mapId`. */
export function mapTrail(doc: ProjectDoc, mapId: string): MapDoc[] {
  const trail: MapDoc[] = []
  let current = getMap(doc, mapId)
  while (current && trail.length <= doc.maps.length) {
    trail.unshift(current)
    current = current.parent ? getMap(doc, current.parent.mapId) : undefined
  }
  return trail
}

/** What a view of the tour is called: its name, or its place in the tour if it has none. */
export const viewName = (name: string, at: number) => name || `View ${at + 1}`
