import { circleRect, pointsRect, unionRects, type Rect } from './geometry'
import { motifReach } from './motifs'
import type { MapDoc, MapElement, World } from './types'

/** A map's worlds by id, and the worlds of each group: what the bounds of its links and groups are made of. */
export interface BoundsIndex {
  worlds: ReadonlyMap<string, World>
  members: ReadonlyMap<string, readonly World[]>
}

export function boundsIndex(map: MapDoc): BoundsIndex {
  const worlds = new Map<string, World>()
  const members = new Map<string, World[]>()
  for (const e of map.elements) {
    if (e.kind !== 'world') continue
    worlds.set(e.id, e)
    if (e.groupId !== null) {
      const group = members.get(e.groupId)
      if (group) group.push(e)
      else members.set(e.groupId, [e])
    }
  }
  return { worlds, members }
}

/**
 * Geometric bounds of an element in world coordinates, or null when only the
 * rendered DOM knows them (text). Links and groups look their worlds up in the
 * map: pass `index` when bounding many elements of it.
 */
export function elementBounds(map: MapDoc, element: MapElement, index?: BoundsIndex): Rect | null {
  switch (element.kind) {
    case 'world':
      return circleRect(element.center, element.radius)
    case 'ornament':
      return circleRect(element.center, element.radius + motifReach(element))
    case 'region':
      return pointsRect(element.nodes)
    case 'image': {
      const { center, width, height } = element
      const a = (element.rotation * Math.PI) / 180
      // half the box's extent along each axis once turned
      const hw = (Math.abs(Math.cos(a)) * width + Math.abs(Math.sin(a)) * height) / 2
      const hh = (Math.abs(Math.sin(a)) * width + Math.abs(Math.cos(a)) * height) / 2
      return { x: center.x - hw, y: center.y - hh, w: hw * 2, h: hh * 2 }
    }
    case 'link': {
      const world = (id: string) => (index ? index.worlds.get(id) : map.elements.find((e): e is World => e.kind === 'world' && e.id === id))
      const ends = [element.source, element.target].flatMap((ref) => world(ref.worldId)?.center ?? [])
      return pointsRect([...ends, ...element.via])
    }
    case 'group': {
      const members = index
        ? (index.members.get(element.id) ?? [])
        : map.elements.filter((e): e is World => e.kind === 'world' && e.groupId === element.id)
      return unionRects(members.map((w) => circleRect(w.center, w.radius)))
    }
    case 'text':
      return element.placement.type === 'path' ? pointsRect(element.placement.nodes) : null
  }
}

/** What a map holds, its frame included: a submap is fitted with its frame in view. */
export function contentBounds(map: MapDoc): Rect | null {
  const index = boundsIndex(map)
  const frame = map.parent?.frame
  return unionRects([...map.elements.flatMap((e) => elementBounds(map, e, index) ?? []), ...(frame ? [circleRect(frame.center, frame.radius)] : [])])
}
