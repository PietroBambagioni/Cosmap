/** Editor actions shared by shortcuts, toolbar and panels. */
import { addElement, deleteElements, groupWorlds, pasteElements } from '../model/commands'
import { newGroup, newImage, newRegion } from '../model/factory'
import { circleRect, unionRects } from '../model/geometry'
import { getMap } from '../model/selectors'
import { readSvgFile } from '../model/svgFile'
import type { Point } from '../model/types'
import { currentDoc, useDocument } from '../store/document'
import { useEditor, zoomAt } from '../store/editor'
import { clipboardElements, copyElements } from './clipboard'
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

export function zoomBy(factor: number): void {
  const { mapId, cameras, viewport } = useEditor.getState()
  const camera = cameras[mapId]
  if (camera) {
    useEditor.getState().setCamera(mapId, zoomAt(camera, { x: viewport.width / 2, y: viewport.height / 2 }, factor))
  }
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
