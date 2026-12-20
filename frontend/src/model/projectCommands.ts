/** Edits of project-level data (metrics, requirements, the map tree) that keep references valid. */
import type { DocDraft } from '../store/document'
import { deleteElements } from './commands'
import { newMap } from './factory'
import type { Sight } from './flight'
import { DEFAULT_FRAME } from './frame'
import { newId } from './ids'

function forEachLink(draft: DocDraft, fn: (link: Extract<DocDraft['maps'][number]['elements'][number], { kind: 'link' }>) => void) {
  for (const map of draft.maps) for (const e of map.elements) if (e.kind === 'link') fn(e)
}

export function addMetric(draft: DocDraft): string {
  const id = newId('m')
  draft.metrics.push({ id, name: 'New metric', unit: 'units', default: 1 })
  return id
}

/** Remove a metric and every link's cost for it. */
export function deleteMetric(draft: DocDraft, id: string): void {
  draft.metrics = draft.metrics.filter((m) => m.id !== id)
  forEachLink(draft, (link) => void delete link.costs[id])
}

export function addRequirement(draft: DocDraft): string {
  const id = newId('req')
  draft.requirements.push({ id, name: 'New requirement' })
  return id
}

/** Remove a requirement; links that needed it no longer do. */
export function deleteRequirement(draft: DocDraft, id: string): void {
  draft.requirements = draft.requirements.filter((r) => r.id !== id)
  forEachLink(draft, (link) => {
    if (link.requires.includes(id)) link.requires = link.requires.filter((r) => r !== id)
  })
}

/** Keep what the view of a map shows, at the end of the tour. */
export function addView(draft: DocDraft, mapId: string, sight: Sight): string {
  const id = newId('view')
  draft.views.push({ id, name: `View ${draft.views.length + 1}`, mapId, center: sight.center, span: sight.width / 2, caption: '' })
  return id
}

/** Move a view one place earlier or later in the tour. */
export function moveView(draft: DocDraft, id: string, by: -1 | 1): void {
  const at = draft.views.findIndex((v) => v.id === id)
  const to = at + by
  if (at < 0 || to < 0 || to >= draft.views.length) return
  const [view] = draft.views.splice(at, 1)
  draft.views.splice(to, 0, view!)
}

/** The submap a world or group opens, created (empty, named after it) if it has none. */
export function ensureSubmap(draft: DocDraft, mapId: string, elementId: string): string | null {
  const element = draft.maps.find((m) => m.id === mapId)?.elements.find((e) => e.id === elementId)
  if (element?.kind !== 'world' && element?.kind !== 'group') return null
  if (element.submapId) return element.submapId
  const map = newMap(element.name || 'Submap', { mapId, elementId, frame: DEFAULT_FRAME })
  draft.maps.push(map)
  element.submapId = map.id
  return map.id
}

/** Delete the submap an element opens, with its own submaps and every link into them. */
export function removeSubmap(draft: DocDraft, elementId: string): void {
  const element = draft.maps.flatMap((m) => m.elements).find((e) => e.id === elementId)
  if ((element?.kind !== 'world' && element?.kind !== 'group') || !element.submapId) return
  const submapId = element.submapId
  const inside = draft.maps.find((m) => m.id === submapId)?.elements.map((e) => e.id) ?? []
  deleteElements(draft, inside)
  // what remains of the tree under the submap is now empty
  const doomed = new Set([submapId])
  for (let grew = true; grew; ) {
    grew = false
    for (const m of draft.maps) {
      if (m.parent && doomed.has(m.parent.mapId) && !doomed.has(m.id)) {
        doomed.add(m.id)
        grew = true
      }
    }
  }
  draft.maps = draft.maps.filter((m) => !doomed.has(m.id))
  draft.views = draft.views.filter((v) => !doomed.has(v.mapId))
  element.submapId = null
}
