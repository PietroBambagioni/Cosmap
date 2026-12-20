/**
 * A submap is the inside of the world or group that opens it: its frame, a circle in the submap, stands for that
 * element's circle in the parent map. Points of any map can so be placed in any other, and links between maps drawn
 * in each: into an element's circle when they lead down, out through a door on the frame when they lead elsewhere.
 */
import type { Camera } from '../store/editor'
import { clampZoom } from '../store/editor'
import type { Exit } from './exits'
import { add, distance, length, scale, sub } from './geometry'
import { unit } from './bezier'
import type { Circle } from './linkPath'
import { getMap } from './selectors'
import type { Frame, Group, Link, MapDoc, MapElement, Point, ProjectDoc, World } from './types'

export const DEFAULT_FRAME: Frame = { center: { x: 0, y: 0 }, radius: 400 }
/** Room a fitted frame leaves about what it holds. */
const FRAME_MARGIN = 60

/** What elements cover, as circles: worlds and ornaments as they are, the rest by their points. */
function contentCircles(elements: readonly MapElement[]): Circle[] {
  return elements.flatMap((e): Circle[] => {
    switch (e.kind) {
      case 'world':
      case 'ornament':
        return [{ center: e.center, radius: e.radius }]
      case 'image':
        return [{ center: e.center, radius: Math.hypot(e.width, e.height) / 2 }]
      case 'region':
        return e.nodes.map((n) => ({ center: n, radius: 0 }))
      case 'text':
        if (e.placement.type === 'point') return [{ center: e.placement, radius: 0 }]
        return e.placement.type === 'path' ? e.placement.nodes.map((n) => ({ center: n, radius: 0 })) : []
      default:
        return []
    }
  })
}

/** A circle about `circles`, centered on their bounding box, `margin` beyond the farthest; null for none. */
export function enclosingCircle(circles: readonly Circle[], margin = 0): Circle | null {
  if (circles.length === 0) return null
  const minX = Math.min(...circles.map((c) => c.center.x - c.radius))
  const maxX = Math.max(...circles.map((c) => c.center.x + c.radius))
  const minY = Math.min(...circles.map((c) => c.center.y - c.radius))
  const maxY = Math.max(...circles.map((c) => c.center.y + c.radius))
  const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
  const reach = Math.max(...circles.map((c) => distance(c.center, center) + c.radius))
  return { center, radius: reach + margin }
}

/** A frame about these elements (the same rule the server's migration uses), or the default for none. */
export function frameAbout(elements: readonly MapElement[]): Frame {
  return enclosingCircle(contentCircles(elements), FRAME_MARGIN) ?? DEFAULT_FRAME
}

/** The circle an element that opens a submap takes in its map: a world's own; about its members, a group's. */
export function openerCircle(map: MapDoc, element: World | Group): Circle | null {
  if (element.kind === 'world') return { center: element.center, radius: element.radius }
  const members = map.elements.filter((e): e is World => e.kind === 'world' && e.groupId === element.id)
  return enclosingCircle(members, element.halo?.padding ?? 0)
}

/** How a submap sits in its parent map. */
export interface Nesting {
  parentId: string
  openerId: string
  /** The opener's circle, in the parent. */
  opener: Circle
  /** The frame, in the submap. */
  frame: Circle
}

export function nesting(doc: ProjectDoc, map: MapDoc): Nesting | null {
  if (!map.parent) return null
  const parent = getMap(doc, map.parent.mapId)
  const element = parent?.elements.find((e) => e.id === map.parent!.elementId)
  if (!parent || (element?.kind !== 'world' && element?.kind !== 'group')) return null
  const opener = openerCircle(parent, element)
  return opener && opener.radius > 0 ? { parentId: parent.id, openerId: element.id, opener, frame: map.parent.frame } : null
}

/** A point of the submap, where it falls in the parent map. */
export const up = (n: Nesting, p: Point) => add(n.opener.center, scale(sub(p, n.frame.center), n.opener.radius / n.frame.radius))
/** A point of the parent map, where it falls in the submap. */
export const down = (n: Nesting, p: Point) => add(n.frame.center, scale(sub(p, n.opener.center), n.frame.radius / n.opener.radius))

/** A map and its ancestors, nearest first. */
function ancestry(doc: ProjectDoc, mapId: string): MapDoc[] {
  const out: MapDoc[] = []
  for (let m = getMap(doc, mapId); m && out.length <= doc.maps.length; m = m.parent ? getMap(doc, m.parent.mapId) : undefined) {
    out.push(m)
  }
  return out
}

/** The deepest map that holds both maps, or is one of them. */
export function commonAncestor(doc: ProjectDoc, aId: string, bId: string): string | null {
  const b = ancestry(doc, bId)
  return ancestry(doc, aId).find((m) => b.some((t) => t.id === m.id))?.id ?? null
}

/** The way down from map `ancestorId` to map `mapId`, a submap and how it sits at each step; null if `ancestorId` is not above it. */
export function descent(doc: ProjectDoc, ancestorId: string, mapId: string): { mapId: string; nesting: Nesting }[] | null {
  const chain = ancestry(doc, mapId)
  const at = chain.findIndex((m) => m.id === ancestorId)
  if (at < 0) return null
  const out: { mapId: string; nesting: Nesting }[] = []
  for (const m of chain.slice(0, at).reverse()) {
    const n = nesting(doc, m)
    if (!n) return null
    out.push({ mapId: m.id, nesting: n })
  }
  return out
}

/** `p`, a point of map `fromId`, where it falls in map `toId`: up to the maps' common ancestor, then down. */
export function projectPoint(doc: ProjectDoc, fromId: string, p: Point, toId: string): Point | null {
  const from = ancestry(doc, fromId)
  const to = ancestry(doc, toId)
  const common = from.findIndex((m) => to.some((t) => t.id === m.id))
  if (common < 0) return null
  let q = p
  for (const m of from.slice(0, common)) {
    const n = nesting(doc, m)
    if (!n) return null
    q = up(n, q)
  }
  for (const m of to.slice(0, to.findIndex((t) => t.id === from[common]!.id)).reverse()) {
    const n = nesting(doc, m)
    if (!n) return null
    q = down(n, q)
  }
  return q
}

/** Where a link to another map ends in this one. */
export type Crossing =
  /** On the circle of the element that opens the way down to the other end. */
  | { kind: 'inward'; circle: Circle }
  /** At a door on this map's frame, `normal` pointing out of it. */
  | { kind: 'door'; at: Point; normal: Point; frame: Circle }

/** How far into the frame a line arriving at a door bends, at most. */
const DOOR_PULL = 160

/**
 * A link to a world of another map, as this map draws it: from the local world into the element that opens the way
 * down, or out to a door on the frame. The far end has no bends of its own: the link's via nodes and its far handle
 * belong to the other map's view.
 */
export function crossCourse(exit: Exit, crossing: Crossing): { link: Link; source: Circle; target: Circle } {
  const { link, local } = exit
  const localIsSource = link.source.worldId === local.id
  const far: Circle = crossing.kind === 'inward' ? crossing.circle : { center: crossing.at, radius: 0 }
  // a line reaches a door square to the frame, from inside
  const farHandle = crossing.kind === 'door' ? scale(crossing.normal, -Math.min(DOOR_PULL, 0.35 * distance(crossing.at, local.center))) : null
  const handle = localIsSource ? link.sourceHandle : link.targetHandle
  return {
    link: { ...link, via: [], sourceHandle: localIsSource ? handle : farHandle, targetHandle: localIsSource ? farHandle : handle },
    source: localIsSource ? local : far,
    target: localIsSource ? far : local,
  }
}

/** The handle at a link's end in this map: it also turns the door that end leaves through. */
export function localHandle(exit: Exit): Point | null {
  return exit.link.source.worldId === exit.local.id ? exit.link.sourceHandle : exit.link.targetHandle
}

/**
 * How a link to another map shows in `map`: into the element that opens the way down to its other end, or out
 * through the frame, toward where the other end lies (or where its end handle points). Null for a link into the
 * local world's own submap, which its enter badge already shows, and when the maps don't nest.
 */
export function crossing(doc: ProjectDoc, map: MapDoc, exit: Exit): Crossing | null {
  const below = ancestry(doc, exit.otherMapId)
  const here = below.findIndex((m) => m.id === map.id)
  if (here > 0) {
    const openerId = below[here - 1]!.parent!.elementId
    if (openerId === exit.local.id) return null
    const opener = map.elements.find((e) => e.id === openerId)
    const circle = opener?.kind === 'world' || opener?.kind === 'group' ? openerCircle(map, opener) : null
    return circle ? { kind: 'inward', circle } : null
  }
  const n = nesting(doc, map)
  if (!n) return null
  const { frame } = n
  const handle = localHandle(exit)
  let toward: Point
  if (handle && length(handle) > 0) toward = handle
  else {
    const other = getMap(doc, exit.otherMapId)?.elements.find((e) => e.id === exit.otherWorldId)
    const far = other?.kind === 'world' ? projectPoint(doc, exit.otherMapId, other.center, map.id) : null
    // the other end may fall on the frame's center (the opener itself): then the door is on the side nearest the world
    toward = far && distance(far, frame.center) > frame.radius * 1e-3 ? sub(far, frame.center) : sub(exit.local.center, frame.center)
  }
  const normal = length(toward) > 0 ? unit(toward) : { x: 0, y: -1 }
  return { kind: 'door', at: add(frame.center, scale(normal, frame.radius)), normal, frame }
}

/** The camera inside a submap that shows it as the camera outside showed it within its opener. */
export function cameraInside(n: Nesting, outside: Camera): Camera {
  const zoom = clampZoom((outside.zoom * n.opener.radius) / n.frame.radius)
  const k = outside.zoom / zoom
  return { zoom, x: n.frame.center.x - (n.opener.center.x - outside.x) * k, y: n.frame.center.y - (n.opener.center.y - outside.y) * k }
}

/** The camera in the parent map that shows the opener where the camera inside showed the frame. */
export function cameraOutside(n: Nesting, inside: Camera): Camera {
  const zoom = clampZoom((inside.zoom * n.frame.radius) / n.opener.radius)
  const k = inside.zoom / zoom
  return { zoom, x: n.opener.center.x - (n.frame.center.x - inside.x) * k, y: n.opener.center.y - (n.frame.center.y - inside.y) * k }
}
