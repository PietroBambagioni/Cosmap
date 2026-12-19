import { cameraInside, cameraOutside, nesting } from '../model/frame'
import { distance } from '../model/geometry'
import { findWorld, getMap } from '../model/selectors'
import type { Point, World } from '../model/types'
import { isShown } from '../model/visibility'
import { currentDoc } from '../store/document'
import { MAX_ZOOM, useEditor, type Camera } from '../store/editor'

/** Show another map, centred on one of its worlds if given (else fitted, or where it was left). */
export function goToMap(mapId: string, focusWorldId?: string): void {
  const editor = useEditor.getState()
  editor.setMap(mapId)
  const world = focusWorldId ? findWorld(currentDoc(), focusWorldId)?.element : undefined
  if (!world) return
  const zoom = editor.cameras[mapId]?.zoom ?? 1
  const { width, height } = editor.viewport
  editor.setCamera(mapId, { zoom, x: world.center.x - width / 2 / zoom, y: world.center.y - height / 2 / zoom })
}

/** Zoomed into a world until its radius is this share of the view's smaller side, its submap shows instead. */
const ENTER_FROM = 0.45
/** Zoomed out of a submap until its frame's radius is less than this share, the parent map shows. */
const LEAVE_BELOW = 0.35

/**
 * Zooming through the frames: into the submap of the world zoomed at once it nearly fills the view (its preview is
 * then most of what is seen) or the zoom can't go further, out to the parent map once the frame is small in the view.
 * The camera moves to the other map so that the view stays as it was. False when there is nothing to cross, and the
 * zoom should go on in this map. `focus` is the point zoomed at, in the map's coordinates.
 */
export function crossByZoom(mapId: string, camera: Camera, zoomingIn: boolean, focus: Point): boolean {
  const doc = currentDoc()
  const editor = useEditor.getState()
  const { width, height } = editor.viewport
  const map = getMap(doc, mapId)
  if (!map || width === 0 || height === 0) return false
  if (zoomingIn) {
    const showAll = editor.mode === 'edit' && editor.showAllZoomLevels
    const layers = new Map(map.layers.map((l) => [l.id, l]))
    const world = map.elements.find((e): e is World => {
      if (e.kind !== 'world' || !e.submapId) return false
      const layer = layers.get(e.layerId)
      const large = e.radius * camera.zoom >= ENTER_FROM * Math.min(width, height) || camera.zoom >= MAX_ZOOM
      return layer !== undefined && layer.visible && isShown(layer, e, camera.zoom, showAll) && large && distance(focus, e.center) <= e.radius
    })
    const submap = world?.submapId ? getMap(doc, world.submapId) : undefined
    const n = submap ? nesting(doc, submap) : null
    if (!submap || !n) return false
    editor.setMap(submap.id)
    editor.setCamera(submap.id, cameraInside(n, camera))
    return true
  }
  const n = nesting(doc, map)
  if (!n || n.frame.radius * camera.zoom >= LEAVE_BELOW * Math.min(width, height)) return false
  editor.setMap(n.parentId)
  editor.setCamera(n.parentId, cameraOutside(n, camera))
  return true
}
