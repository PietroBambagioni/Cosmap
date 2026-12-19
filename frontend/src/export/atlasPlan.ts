/**
 * What the PDF atlas holds, decided from the project alone: a page per map in the order of the map tree, the places
 * on each map that can be clicked, and the lore entries that follow the maps. Positions are in map coordinates; the
 * PDF writer turns them into page coordinates once it knows the area each map image covers.
 */
import { doorBadge, mapExits } from '../model/exits'
import { crossing, openerCircle } from '../model/frame'
import { circleRect, inflateRect, pointsRect, unionRects, type Rect } from '../model/geometry'
import { linkCost } from '../model/routes'
import { getMap, mapTrail, mapTree } from '../model/selectors'
import type { Group, Link, MapDoc, MapElement, Point, ProjectDoc, Region, World } from '../model/types'

export type Target = { kind: 'map'; mapId: string } | { kind: 'entry'; elementId: string }

/** A clickable area of a map page, in map coordinates. */
export interface Hotspot {
  rect: Rect
  target: Target
  label: string
}

/** An "enter" mark drawn over a map at a fixed size on the page, leading into a submap. */
export interface Badge {
  at: Point
  /** How far above `at` the mark stands on the page, in points. */
  above: number
  mapId: string
  label: string
}

export interface MapPlan {
  map: MapDoc
  depth: number
  /** The maps from the root down to this one. */
  trail: MapDoc[]
  hotspots: Hotspot[]
  badges: Badge[]
}

export interface Fact {
  label: string
  value: string
}

type LoreElement = World | Group | Link | Region

export interface Entry {
  elementId: string
  mapId: string
  kind: 'World' | 'Group' | 'Link' | 'Region'
  title: string
  facts: Fact[]
  lore: string
  submap: { id: string; name: string } | null
  /** The part of its map to show for it, in map coordinates. */
  focus: Rect | null
}

export interface AtlasPlan {
  maps: MapPlan[]
  /** Map by map, in the order of the pages, and by title within a map. */
  entries: Entry[]
}

const KIND = { world: 'World', group: 'Group', link: 'Link', region: 'Region' } as const

export function planAtlas(doc: ProjectDoc): AtlasPlan {
  const worlds = new Map<string, World>()
  for (const m of doc.maps) for (const e of m.elements) if (e.kind === 'world') worlds.set(e.id, e)
  const worldName = (id: string) => worlds.get(id)?.name || 'Unnamed world'
  const tree = mapTree(doc)
  const maps = tree.map(({ map, depth }) => planMap(doc, map, depth))
  const entries = tree.flatMap(({ map }) =>
    map.elements
      // what a hidden layer holds stays out, as it does in the viewer
      .filter((e): e is LoreElement => isLoreElement(e) && e.lore.trim() !== '' && isDrawn(map, e))
      .map((e) => entry(doc, map, e, worldName))
      .sort((a, b) => a.title.localeCompare(b.title) || (a.elementId < b.elementId ? -1 : 1)),
  )
  return { maps, entries }
}

function isLoreElement(e: MapElement): e is LoreElement {
  return e.kind === 'world' || e.kind === 'group' || e.kind === 'link' || e.kind === 'region'
}

function isDrawn(map: MapDoc, e: MapElement): boolean {
  // the atlas draws every zoom level, so only hidden layers hide an element
  return map.layers.some((l) => l.id === e.layerId && l.visible)
}

function planMap(doc: ProjectDoc, map: MapDoc, depth: number): MapPlan {
  const hotspots: Hotspot[] = []
  const badges: Badge[] = []
  for (const e of map.elements) {
    if ((e.kind !== 'world' && e.kind !== 'group') || !isDrawn(map, e)) continue
    const submap = e.submapId ? getMap(doc, e.submapId) : undefined
    if (e.kind === 'world') {
      const target: Target | null = e.lore.trim() ? { kind: 'entry', elementId: e.id } : submap ? { kind: 'map', mapId: submap.id } : null
      if (target) hotspots.push({ rect: circleRect(e.center, e.radius), target, label: e.name || 'Unnamed world' })
    }
    if (submap) {
      const at = badgePlace(map, e)
      if (at) badges.push({ ...at, mapId: submap.id, label: `Enter ${submap.name}` })
    }
  }
  for (const exit of mapExits(doc, map)) {
    if (!isDrawn(map, exit.local)) continue
    const c = crossing(doc, map, exit)
    if (c?.kind !== 'door') continue
    const size = Math.max(1, c.frame.radius / 360)
    const badge = doorBadge(c.at, c.normal, size, exit.otherName)
    const rect = unionRects([circleRect(c.at, 5 * size), { x: badge.center.x - badge.w / 2, y: badge.center.y - badge.h / 2, w: badge.w, h: badge.h }])!
    hotspots.push({ rect, target: { kind: 'map', mapId: exit.otherMapId }, label: `Go to ${exit.otherName || 'the linked world'}` })
  }
  return { map, depth, trail: mapTrail(doc, map.id), hotspots, badges }
}

/** Where the explore mode puts an element's enter badge (see Affordances). */
function badgePlace(map: MapDoc, e: World | Group): { at: Point; above: number } | null {
  if (e.kind === 'world') return { at: { x: e.center.x + e.radius * 0.72, y: e.center.y + e.radius * 0.72 }, above: 0 }
  if (e.label.placement.type === 'point') return { at: { x: e.label.placement.x, y: e.label.placement.y }, above: 16 }
  // a group whose name follows a path: the top of the circle about its worlds
  const circle = openerCircle(map, e)
  return circle ? { at: { x: circle.center.x, y: circle.center.y - circle.radius }, above: 0 } : null
}

function entry(doc: ProjectDoc, map: MapDoc, e: LoreElement, worldName: (id: string) => string): Entry {
  const facts: Fact[] = []
  let title = e.name || 'Unnamed'
  let focus: Rect | null = null
  if (e.kind === 'world') {
    const group = e.groupId ? map.elements.find((g) => g.id === e.groupId) : undefined
    if (group?.kind === 'group') facts.push({ label: 'Part of', value: group.name || 'an unnamed group' })
    focus = circleRect(e.center, e.radius * 4)
  } else if (e.kind === 'group') {
    const circle = openerCircle(map, e)
    focus = circle ? inflateRect(circleRect(circle.center, circle.radius), circle.radius * 0.3) : null
  } else if (e.kind === 'region') {
    focus = pointsRect(e.nodes)
  } else {
    const from = worldName(e.source.worldId)
    const to = worldName(e.target.worldId)
    title = e.name || `${from} to ${to}`
    facts.push({ label: 'Way', value: e.direction === 'both' ? `Between ${from} and ${to}, both ways` : `From ${from} to ${to}` })
    for (const m of doc.metrics) {
      facts.push({ label: m.name, value: `${linkCost(e, m)} ${m.unit}${e.costs[m.id] === undefined ? ' (default)' : ''}`.trim() })
    }
    if (e.requires.length > 0) {
      facts.push({ label: 'Requires', value: e.requires.map((id) => doc.requirements.find((r) => r.id === id)?.name ?? id).join(', ') })
    }
    const ends = [e.source, e.target].filter((end) => end.mapId === map.id).flatMap((end) => worlds(map, end.worldId))
    focus = pointsRect([...ends.map((w) => w.center), ...e.via])
  }
  const submapId = e.kind === 'world' || e.kind === 'group' ? e.submapId : null
  const submap = submapId ? getMap(doc, submapId) : undefined
  return {
    elementId: e.id,
    mapId: map.id,
    kind: KIND[e.kind],
    title,
    facts,
    lore: e.lore,
    submap: submap ? { id: submap.id, name: submap.name } : null,
    focus,
  }
}

function worlds(map: MapDoc, id: string): World[] {
  const w = map.elements.find((e) => e.id === id)
  return w?.kind === 'world' ? [w] : []
}
