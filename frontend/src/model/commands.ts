/**
 * Edits on a document draft. Each keeps the document consistent with the
 * backend's integrity rules (references, submaps, cross-map links).
 */
import type { DocDraft } from '../store/document'
import { newMap, newWorld } from './factory'
import { frameAbout } from './frame'
import { newId } from './ids'
import { crossLinkCourses } from './linkCourse'
import type { MapDoc, MapElement, Point, ProjectDoc } from './types'

type DraftMap = DocDraft['maps'][number]
type DraftElement = DraftMap['elements'][number]

function draftMap(draft: DocDraft, mapId: string): DraftMap {
  const map = draft.maps.find((m) => m.id === mapId)
  if (!map) throw new Error(`unknown map ${mapId}`)
  return map
}

function draftElements(draft: DocDraft): Map<string, DraftElement> {
  const index = new Map<string, DraftElement>()
  for (const map of draft.maps) for (const element of map.elements) index.set(element.id, element)
  return index
}

export function addElement(draft: DocDraft, mapId: string, element: MapElement): void {
  draftMap(draft, mapId).elements.push(element)
}

export function translateElements(draft: DocDraft, ids: readonly string[], dx: number, dy: number): void {
  const wanted = new Set(ids)
  const index = draftElements(draft)
  const groupsMoved = new Set<string>()
  for (const id of wanted) {
    const element = index.get(id)
    if (element?.kind === 'group') groupsMoved.add(id)
  }
  for (const map of draft.maps) {
    for (const element of map.elements) {
      const memberOfMovedGroup = element.kind === 'world' && element.groupId !== null && groupsMoved.has(element.groupId)
      if (wanted.has(element.id) || memberOfMovedGroup) translateElement(element, dx, dy)
    }
  }
}

function translateNodes(nodes: { x: number; y: number }[], dx: number, dy: number): void {
  for (const node of nodes) {
    node.x += dx
    node.y += dy
  }
}

function translateElement(element: DraftElement, dx: number, dy: number): void {
  switch (element.kind) {
    case 'world':
    case 'ornament':
    case 'image':
      element.center.x += dx
      element.center.y += dy
      return
    case 'link':
      translateNodes(element.via, dx, dy)
      return
    case 'region':
      translateNodes(element.nodes, dx, dy)
      return
    case 'group':
      translatePlacement(element.label.placement, dx, dy)
      return
    case 'text':
      translatePlacement(element.placement, dx, dy)
      return
  }
}

function translatePlacement(placement: Extract<DraftElement, { kind: 'text' }>['placement'], dx: number, dy: number) {
  if (placement.type === 'point') {
    placement.x += dx
    placement.y += dy
  } else if (placement.type === 'path') {
    translateNodes(placement.nodes, dx, dy)
  }
}

/** Every map below `mapId`, including itself. */
function subtree(doc: ProjectDoc | DocDraft, mapId: string): Set<string> {
  const out = new Set([mapId])
  let grew = true
  while (grew) {
    grew = false
    for (const map of doc.maps) {
      if (map.parent && out.has(map.parent.mapId) && !out.has(map.id)) {
        out.add(map.id)
        grew = true
      }
    }
  }
  return out
}

/**
 * Delete elements and everything that depends on them: submaps opened by a
 * deleted world or group, links touching a deleted world, and group
 * membership. Text that followed a deleted link stays, at a fixed point.
 */
export function deleteElements(draft: DocDraft, ids: readonly string[]): void {
  const index = draftElements(draft)
  const doomedMaps = new Set<string>()
  for (const id of ids) {
    const element = index.get(id)
    if ((element?.kind === 'world' || element?.kind === 'group') && element.submapId) {
      for (const mapId of subtree(draft, element.submapId)) doomedMaps.add(mapId)
    }
  }
  const doomed = new Set(ids)
  for (const map of draft.maps) {
    if (doomedMaps.has(map.id)) for (const element of map.elements) doomed.add(element.id)
  }
  for (const map of draft.maps) {
    for (const element of map.elements) {
      if (element.kind === 'link' && (doomed.has(element.source.worldId) || doomed.has(element.target.worldId))) {
        doomed.add(element.id)
      }
    }
  }
  for (const map of draft.maps) {
    for (const element of map.elements) {
      if (doomed.has(element.id)) continue
      if (element.kind === 'world' && element.groupId && doomed.has(element.groupId)) element.groupId = null
      const placement =
        element.kind === 'text' ? element.placement : element.kind === 'group' ? element.label.placement : null
      if (placement?.type === 'link' && doomed.has(placement.linkId)) {
        const at = linkMidpoint(draft, index, placement.linkId)
        const replacement = { type: 'point' as const, x: at.x, y: at.y, rotation: 0 }
        if (element.kind === 'text') element.placement = replacement
        else if (element.kind === 'group') element.label.placement = replacement
      }
    }
  }
  draft.maps = draft.maps.filter((m) => !doomedMaps.has(m.id))
  draft.views = draft.views.filter((v) => !doomedMaps.has(v.mapId))
  for (const map of draft.maps) {
    map.elements = map.elements.filter((e) => !doomed.has(e.id))
    if (map.parent && doomed.has(map.parent.elementId)) map.parent = null // unreachable: its subtree is gone
  }
}

/** Where elements go: a new submap of their map, opened by a new world named `name`, or a submap their map has. */
export type SubmapTarget = { kind: 'new'; name: string } | { kind: 'existing'; mapId: string }

/**
 * Move elements of a map into a submap of it, keeping what they look like and what they join. A new submap is opened
 * by a new world standing where they were, its frame about them, so they keep their coordinates; an existing one takes
 * them about its frame's center. A group takes its members along, and a world that leaves its group (or whose group
 * leaves) loses it. A link goes along when it would otherwise be stored apart from both its ends; one that stays joins
 * the two maps. Text on a link follows it; text and group labels parted from their link are set down where it was.
 * Submaps the moved elements open now hang from the submap. Returns the id of the element that opens the submap, or
 * null when nothing could move (the opener never moves into its own submap).
 */
export function moveToSubmap(draft: DocDraft, mapId: string, ids: readonly string[], target: SubmapTarget): string | null {
  const source = draft.maps.find((m) => m.id === mapId)
  if (!source) return null
  const existing = target.kind === 'existing' ? draft.maps.find((m) => m.id === target.mapId && m.parent?.mapId === mapId) : undefined
  if (target.kind === 'existing' && !existing) return null
  const openerId = existing?.parent?.elementId
  const index = draftElements(draft)

  const wanted = new Set(ids.filter((id) => id !== openerId && source.elements.some((e) => e.id === id && e.kind !== 'link')))
  for (const e of source.elements) {
    if (e.kind === 'world' && e.groupId && wanted.has(e.groupId) && e.id !== openerId) wanted.add(e.id)
  }
  const worlds = new Set(source.elements.filter((e) => e.kind === 'world' && wanted.has(e.id)).map((e) => e.id))
  const stays = (ref: { mapId: string; worldId: string }) => ref.mapId === mapId && !worlds.has(ref.worldId)
  for (const e of source.elements) {
    if (e.kind === 'link' && !stays(e.source) && !stays(e.target)) wanted.add(e.id)
  }
  for (const e of source.elements) {
    if (e.kind === 'text' && e.placement.type === 'link' && wanted.has(e.placement.linkId)) wanted.add(e.id)
  }
  const moving = source.elements.filter((e) => wanted.has(e.id))
  if (moving.length === 0) return null
  // set down what is parted from its link, while both are still where they were
  for (const e of source.elements) {
    const placement = e.kind === 'text' ? e.placement : e.kind === 'group' ? e.label.placement : null
    if (placement?.type !== 'link' || wanted.has(e.id) === wanted.has(placement.linkId)) continue
    const at = linkMidpoint(draft, index, placement.linkId)
    const point = { type: 'point' as const, x: at.x, y: at.y, rotation: 0 }
    if (e.kind === 'text') e.placement = point
    else if (e.kind === 'group') e.label.placement = point
  }

  const about = frameAbout(moving)
  let dest: DraftMap
  let opener: string
  if (existing) {
    dest = existing
    opener = existing.parent!.elementId
    const dx = existing.parent!.frame.center.x - about.center.x
    const dy = existing.parent!.frame.center.y - about.center.y
    if (dx !== 0 || dy !== 0) translateElements(draft, [...wanted], dx, dy)
  } else {
    const name = target.kind === 'new' ? target.name : 'Submap'
    const layerId = moving.find((e) => e.kind === 'world')?.layerId ?? moving[0]!.layerId
    const world = { ...newWorld(layerId, { ...about.center }), name }
    const map = newMap(name, { mapId, elementId: world.id, frame: about })
    world.submapId = map.id
    draft.maps.push(map)
    source.elements.push(world)
    dest = draft.maps.at(-1)!
    opener = world.id
  }

  // each element goes to the submap's layer of the same name, made if it has none
  for (const e of moving) {
    const layer = source.layers.find((l) => l.id === e.layerId)
    let match = dest.layers.find((l) => l.name === layer?.name)
    if (!match) {
      match = { ...(layer ?? { name: 'Moved', visible: true, locked: false, minZoom: null, maxZoom: null }), id: newId('layer') }
      dest.layers.push(match)
    }
    e.layerId = match.id
  }
  for (const e of moving) if (e.kind === 'world' && e.groupId && !wanted.has(e.groupId)) e.groupId = null
  for (const e of source.elements) if (e.kind === 'world' && e.groupId && wanted.has(e.groupId) && !wanted.has(e.id)) e.groupId = null
  source.elements = source.elements.filter((e) => !wanted.has(e.id))
  dest.elements.push(...moving)

  for (const map of draft.maps) {
    for (const e of map.elements) {
      if (e.kind !== 'link') continue
      if (worlds.has(e.source.worldId)) e.source.mapId = dest.id
      if (worlds.has(e.target.worldId)) e.target.mapId = dest.id
    }
    if (map.parent?.mapId === mapId && wanted.has(map.parent.elementId)) map.parent.mapId = dest.id
  }
  return opener
}

/**
 * Halfway along a link, in the map it is stored in: between its worlds' centers, or for a link to another map, along
 * the course that map draws it on. The origin for a link the document doesn't have.
 */
function linkMidpoint(draft: DocDraft, index: Map<string, DraftElement>, linkId: string): Point {
  const link = index.get(linkId)
  if (link?.kind !== 'link') return { x: 0, y: 0 }
  if (link.source.mapId !== link.target.mapId) {
    const map = draft.maps.find((m) => m.elements.some((e) => e.id === linkId))
    const nodes = map && crossLinkCourses(draft, map, new Set([linkId])).get(linkId)
    if (!nodes) return { x: 0, y: 0 }
    const [first, last] = [nodes[0]!, nodes.at(-1)!]
    return { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 }
  }
  const a = index.get(link.source.worldId)
  const b = index.get(link.target.worldId)
  if (a?.kind !== 'world' || b?.kind !== 'world') return { x: 0, y: 0 }
  return { x: (a.center.x + b.center.x) / 2, y: (a.center.y + b.center.y) / 2 }
}

/**
 * Insert copies of `elements` into a map with fresh ids, shifted by `offset`.
 * References between copied elements are remapped; links whose ends were not
 * both copied are dropped, and text that followed a link not copied is set down
 * halfway along it; copies never open a submap. References to styles,
 * metrics and requirements the document does not have (the elements were copied
 * from another project, or before one was deleted) are dropped. Returns the new ids.
 */
export function pasteElements(
  draft: DocDraft,
  mapId: string,
  elements: readonly MapElement[],
  offset: Point,
): string[] {
  const target = draftMap(draft, mapId)
  const layerIds = new Set(target.layers.map((l) => l.id))
  const fallbackLayer = (element: MapElement, source: MapDoc | undefined) => {
    if (layerIds.has(element.layerId)) return element.layerId
    const name = source?.layers.find((l) => l.id === element.layerId)?.name
    return target.layers.find((l) => l.name === name)?.id ?? target.layers.at(-1)!.id
  }
  const sourceMap = (id: string) => draft.maps.find((m) => m.elements.some((e) => e.id === id)) as MapDoc | undefined

  const ids = new Map(elements.map((e) => [e.id, newId(e.kind[0] ?? 'e')]))
  // A copied world joins the copy of its group, or keeps its group if that lives in the target map.
  const groupsHere = new Set(target.elements.filter((e) => e.kind === 'group').map((e) => e.id))
  const remapGroup = (groupId: string | null) =>
    groupId === null ? null : (ids.get(groupId) ?? (groupsHere.has(groupId) ? groupId : null))
  const known = (items: readonly { id: string }[]) => new Set(items.map((item) => item.id))
  const worldStyles = known(draft.styles.world)
  const linkStyles = known(draft.styles.link)
  const textStyles = known(draft.styles.text)
  const metrics = known(draft.metrics)
  const requirements = known(draft.requirements)
  const ifKnown = (id: string | null, existing: Set<string>) => (id !== null && existing.has(id) ? id : null)
  const copies: MapElement[] = []
  for (const original of elements) {
    if (original.kind === 'link' && !(ids.has(original.source.worldId) && ids.has(original.target.worldId))) continue
    const copy = structuredClone(original) as MapElement
    copy.id = ids.get(original.id)!
    copy.layerId = fallbackLayer(original, sourceMap(original.id))
    switch (copy.kind) {
      case 'world':
        copy.submapId = null
        copy.groupId = remapGroup(copy.groupId)
        copy.styleId = ifKnown(copy.styleId, worldStyles)
        copy.label.textStyleId = ifKnown(copy.label.textStyleId, textStyles)
        break
      case 'group':
        copy.submapId = null
        copy.worldStyleId = ifKnown(copy.worldStyleId, worldStyles)
        copy.label.textStyleId = ifKnown(copy.label.textStyleId, textStyles)
        break
      case 'link':
        copy.source = { mapId, worldId: ids.get(copy.source.worldId)! }
        copy.target = { mapId, worldId: ids.get(copy.target.worldId)! }
        copy.styleId = ifKnown(copy.styleId, linkStyles)
        copy.costs = Object.fromEntries(Object.entries(copy.costs).filter(([id]) => metrics.has(id)))
        copy.requires = copy.requires.filter((id) => requirements.has(id))
        break
      case 'text':
        copy.styleId = ifKnown(copy.styleId, textStyles)
        break
    }
    copies.push(copy)
  }
  const index = draftElements(draft)
  for (const copy of copies) {
    const placement = copy.kind === 'text' ? copy.placement : copy.kind === 'group' ? copy.label.placement : null
    if (placement?.type === 'link') {
      const linkCopy = ids.get(placement.linkId)
      if (linkCopy && copies.some((c) => c.id === linkCopy)) {
        placement.linkId = linkCopy
        continue
      }
      const at = linkMidpoint(draft, index, placement.linkId)
      const point = { type: 'point' as const, x: at.x, y: at.y, rotation: 0 }
      if (copy.kind === 'text') copy.placement = point
      else if (copy.kind === 'group') copy.label.placement = point
    }
  }
  const draftCopies = copies as DraftElement[]
  target.elements.push(...draftCopies)
  // members of a copied group move with it
  const copiedGroups = new Set(copies.filter((c) => c.kind === 'group').map((c) => c.id))
  const toMove = copies.filter((c) => !(c.kind === 'world' && c.groupId && copiedGroups.has(c.groupId)))
  translateElements(
    draft,
    toMove.map((c) => c.id),
    offset.x,
    offset.y,
  )
  return copies.map((c) => c.id)
}

/** Add a group and make the given worlds (of the same map) its members. */
export function groupWorlds(draft: DocDraft, mapId: string, group: MapElement & { kind: 'group' }, worldIds: readonly string[]): void {
  const map = draftMap(draft, mapId)
  map.elements.push(group)
  for (const element of map.elements) {
    if (element.kind === 'world' && worldIds.includes(element.id)) element.groupId = group.id
  }
}
