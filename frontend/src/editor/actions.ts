/** Editor actions shared by shortcuts, toolbar and panels. */
import { crossByZoom } from '../explore/navigation'
import { align, distribute, fitCircle, onCircle, type Alignment, type Move } from '../model/arrange'
import { elementBounds } from '../model/bounds'
import { addElement, deleteElements, groupWorlds, pasteElements, translateElements } from '../model/commands'
import { newGroup, newImage, newRegion } from '../model/factory'
import { circleRect, unionRects } from '../model/geometry'
import { getMap } from '../model/selectors'
import { readSvgFile } from '../model/svgFile'
import type { MapDoc, MapElement, Ornament, Point } from '../model/types'
import { currentDoc, useDocument } from '../store/document'
import { useEditor, zoomAt } from '../store/editor'
import { clipboardElements, copyElements } from './clipboard'
import { domBounds } from './domBounds'
import { isEditable, targetLayerId } from './tools'

function selectedElements() {
  const { mapId, selection } = useEditor.getState()
  const map = getMap(currentDoc(), mapId)
  return map ? map.elements.filter((e) => selection.includes(e.id) && isEditable(map, e.layerId)) : []
}

export function deleteSelection(): void {
  const ids = selectedElements().map((e) => e.id)
  if (ids.length === 0) return
  useDocument.getState().apply((d) => deleteElements(d, ids))
  useEditor.getState().select([])
}

export function copySelection(): void {
  const elements = selectedElements()
  if (elements.length > 0) copyElements(elements)
}

export function paste(): void {
  const { elements, offset } = clipboardElements()
  if (elements.length === 0) return
  const { mapId } = useEditor.getState()
  let ids: string[] = []
  useDocument.getState().apply((d) => {
    ids = pasteElements(d, mapId, elements, { x: offset, y: offset })
  })
  useEditor.getState().select(ids)
}

export function duplicateSelection(): void {
  const elements = selectedElements()
  if (elements.length === 0) return
  const { mapId } = useEditor.getState()
  let ids: string[] = []
  useDocument.getState().apply((d) => {
    ids = pasteElements(d, mapId, elements, { x: 20, y: 20 })
  })
  useEditor.getState().select(ids)
}

export function selectAll(): void {
  const { mapId } = useEditor.getState()
  const map = getMap(currentDoc(), mapId)
  if (map) useEditor.getState().select(map.elements.filter((e) => isEditable(map, e.layerId)).map((e) => e.id))
}

/** Zoom about the middle of the view: far enough in or out, it goes on in a submap or the parent map, as the wheel does. */
export function zoomBy(factor: number): void {
  const { mapId, cameras, viewport } = useEditor.getState()
  const camera = cameras[mapId]
  if (!camera) return
  const at = { x: viewport.width / 2, y: viewport.height / 2 }
  const next = zoomAt(camera, at, factor)
  const focus = { x: next.x + at.x / next.zoom, y: next.y + at.y / next.zoom }
  if (factor !== 1 && crossByZoom(mapId, next, factor > 1, focus)) return
  useEditor.getState().setCamera(mapId, next)
}

export function fitView(): void {
  useEditor.getState().resetCamera(useEditor.getState().mapId)
}

/** Put the selected worlds in a new group, drawn on the Regions layer so the halo sits behind them. */
export function groupSelection(): void {
  const { mapId } = useEditor.getState()
  const map = getMap(currentDoc(), mapId)
  const worlds = selectedElements().filter((e) => e.kind === 'world')
  if (!map || worlds.length === 0) return
  const bounds = unionRects(worlds.map((w) => circleRect(w.center, w.radius)))!
  const layerId =
    map.layers.find((l) => l.name === 'Regions' && l.visible && !l.locked)?.id ?? targetLayerId(map, useEditor.getState().activeLayerId)
  if (!layerId) return
  const group = newGroup(layerId, 'New group', { x: bounds.x + bounds.w / 2, y: bounds.y - 30 })
  useDocument.getState().apply((d) => groupWorlds(d, mapId, group, worlds.map((w) => w.id)))
  useEditor.getState().select([group.id])
}

/** Close the path drawn with the pen tool into a region; it needs at least 3 nodes. */
export function finishPen(): void {
  const editor = useEditor.getState()
  const nodes = editor.pen
  const map = getMap(currentDoc(), editor.mapId)
  if (!nodes || !map) return
  editor.setPen(null)
  if (nodes.length < 3) return
  const layerId = targetLayerId(map, editor.activeLayerId)
  if (!layerId) return
  const region = newRegion(layerId, nodes)
  useDocument.getState().apply((d) => addElement(d, map.id, region))
  editor.select([region.id])
}

/** Ask for a file with the system's file picker: the chosen one, or null if none was. */
function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.click()
  })
}

/** On screen, the longer side of a just-placed image, in pixels. */
const PLACED_IMAGE_PX = 200

/** Ask for an SVG file and put it on map `mapId`, centred on `center`, at a size that suits `zoom`. */
export async function placeImage(mapId: string, layerId: string, center: Point, zoom: number): Promise<void> {
  const file = await pickFile('.svg,image/svg+xml')
  if (!file) return
  let svg: { href: string; aspect: number }
  try {
    svg = await readSvgFile(file)
  } catch (e) {
    window.alert(e instanceof Error ? e.message : String(e))
    return
  }
  const long = Math.round(PLACED_IMAGE_PX / zoom)
  const [width, height] = svg.aspect >= 1 ? [long, long / svg.aspect] : [long * svg.aspect, long]
  const image = newImage(layerId, center, svg.href, width, height)
  useDocument.getState().apply((d) => addElement(d, mapId, image))
  useEditor.getState().select([image.id])
}

export type Arrangement = Alignment | 'space-x' | 'space-y' | 'circle'

/**
 * What of these elements an arrangement moves. Links follow their worlds and are left out, and so does text placed on
 * a link; so are the worlds of a group that is moved, which go with it. With one ornament among at least three, that
 * ornament is the orbit: put on a circle, the others go round its ring and it stays.
 */
export function arrangeTargets(map: MapDoc, elements: readonly MapElement[]): { movers: MapElement[]; orbit: Ornament | null } {
  const editable = elements.filter((e) => isEditable(map, e.layerId))
  const groups = new Set(editable.filter((e) => e.kind === 'group').map((e) => e.id))
  const follows = (e: MapElement) =>
    e.kind === 'link' || (e.kind === 'text' && e.placement.type === 'link') || (e.kind === 'world' && e.groupId !== null && groups.has(e.groupId))
  const movers = editable.filter((e) => !follows(e))
  const ornaments = movers.filter((e): e is Ornament => e.kind === 'ornament')
  return { movers, orbit: ornaments.length === 1 && movers.length >= 3 ? ornaments[0]! : null }
}

/** Align, space or ring the selection, as one step to undo. */
export function arrangeSelection(how: Arrangement): void {
  const map = getMap(currentDoc(), useEditor.getState().mapId)
  if (!map) return
  const targets = arrangeTargets(map, selectedElements())
  const orbit = how === 'circle' ? targets.orbit : null
  const svg = document.querySelector<SVGSVGElement>('svg.canvas')
  const items = targets.movers.flatMap((e) => {
    const bounds = e === orbit ? null : (elementBounds(map, e) ?? domBounds(svg, e.id))
    return bounds ? [{ id: e.id, bounds }] : []
  })
  if (items.length < 2) return
  let moves: Move[]
  if (how === 'space-x' || how === 'space-y') moves = distribute(items, how === 'space-x' ? 'x' : 'y')
  else if (how === 'circle') {
    moves = onCircle(items, orbit ? { center: orbit.center, radius: orbit.radius, startAngle: orbit.startAngle, endAngle: orbit.endAngle } : fitCircle(items))
  } else moves = align(items, how)
  const moved = moves.filter((m) => Math.abs(m.dx) > 1e-9 || Math.abs(m.dy) > 1e-9)
  if (moved.length === 0) return
  useDocument.getState().apply((d) => {
    for (const m of moved) translateElements(d, [m.id], m.dx, m.dy)
  })
}
