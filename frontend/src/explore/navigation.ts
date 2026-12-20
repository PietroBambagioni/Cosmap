import { canvasCovers } from '../editor/domBounds'
import { elementBounds } from '../model/bounds'
import { clearArea } from '../model/clearArea'
import { cameraAt, flight, sightOf, type Place, type Sight } from '../model/flight'
import { cameraInside, cameraOutside, nesting } from '../model/frame'
import { distance, type Rect } from '../model/geometry'
import { findWorld, getMap } from '../model/selectors'
import type { Point, View, World } from '../model/types'
import { isShown } from '../model/visibility'
import { currentDoc } from '../store/document'
import { clampZoom, MAX_ZOOM, useEditor, type Camera } from '../store/editor'
import { useExplore } from '../store/explore'

/** The part of the canvas that nothing covers, in its pixels: what is brought into view is framed there. */
function clearView(): Rect {
  const { width, height } = useEditor.getState().viewport
  return clearArea({ x: 0, y: 0, w: width, h: height }, canvasCovers(), (part) => Math.min(part.w, part.h))
}

/** The camera that shows `p` in the middle of `area` of the canvas, at `zoom`. */
const centring = (p: Point, zoom: number, area: Rect): Camera => ({ zoom, x: p.x - (area.x + area.w / 2) / zoom, y: p.y - (area.y + area.h / 2) / zoom })

/** What a camera looks at in `area` of the canvas, and the camera that looks at a sight there. */
const sightIn = (camera: Camera, area: Rect): Sight =>
  sightOf({ ...camera, x: camera.x + area.x / camera.zoom, y: camera.y + area.y / camera.zoom }, { width: area.w, height: area.h })
const cameraIn = (sight: Sight, area: Rect): Camera => centring(sight.center, cameraAt(sight, { width: area.w, height: area.h }).zoom, area)

/** What a camera looks at in the part of the canvas nothing covers: what a view keeps, to be shown there again. */
export function framedSight(camera: Camera): Sight {
  return sightIn(camera, clearView())
}

/** Show another map, centred on one of its worlds if given (else fitted, or where it was left). */
export function goToMap(mapId: string, focusWorldId?: string): void {
  const editor = useEditor.getState()
  editor.setMap(mapId)
  const world = focusWorldId ? findWorld(currentDoc(), focusWorldId)?.element : undefined
  if (!world) return
  editor.setCamera(mapId, centring(world.center, editor.cameras[mapId]?.zoom ?? 1, clearView()))
}

/** The most of the view an element brought into view takes, and the least (as shares of its smaller side). */
const FOCUS_MOST = 0.5
const FOCUS_LEAST = 0.12

/**
 * Bring an element into view: its map shown, centred on it, at the zoom the map was at unless that leaves it tiny or
 * cut off, and always at a zoom it is drawn at. Then it is selected when editing, or its lore opened when exploring.
 */
export function focusElement(mapId: string, elementId: string): void {
  const map = getMap(currentDoc(), mapId)
  const element = map?.elements.find((e) => e.id === elementId)
  if (!map || !element) return
  const editor = useEditor.getState()
  editor.setMap(mapId)
  const bounds = elementBounds(map, element)
  const area = clearView()
  if (bounds && area.w > 0 && area.h > 0) {
    // the zoom at which the element fills the view's smaller side
    const fill = Math.min(area.w / Math.max(bounds.w, 1), area.h / Math.max(bounds.h, 1))
    let zoom = Math.min(Math.max(editor.cameras[mapId]?.zoom ?? 1, fill * FOCUS_LEAST), fill * FOCUS_MOST)
    if (!(editor.mode === 'edit' && editor.showAllZoomLevels)) {
      for (const range of [map.layers.find((l) => l.id === element.layerId), element]) {
        if (range && range.minZoom !== null) zoom = Math.max(zoom, range.minZoom)
        if (range && range.maxZoom !== null) zoom = Math.min(zoom, range.maxZoom)
      }
    }
    editor.setCamera(mapId, centring({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, clampZoom(zoom), area))
  }
  if (editor.mode === 'edit') editor.select([elementId])
  else useExplore.getState().setLore(elementId)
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

/** How long a flight takes per unit of its way (see `zoomPath`), and the least and most it takes. */
const FLIGHT_MS = 800
const FLIGHT_LEAST_MS = 400
const FLIGHT_MOST_MS = 2400

let flying: number | null = null

/** Stop a flight under way where it is. */
export function stopFlight(): void {
  if (flying !== null) cancelAnimationFrame(flying)
  flying = null
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** Show a place, in its map, framed in `area` of the canvas. */
function place(at: Place, area: Rect): Camera {
  const editor = useEditor.getState()
  if (editor.mapId !== at.mapId) editor.setMap(at.mapId)
  const camera = cameraIn(at.sight, area)
  editor.setCamera(at.mapId, camera)
  return camera
}

/**
 * Fly to a saved view, through the frames when it is in another map: at once if the reader asked for less motion.
 * A flight under way stops where it is, for the new one; one the reader takes over (by panning, zooming or opening a
 * map) stops there.
 */
export function showView(view: View): void {
  stopFlight()
  const editor = useEditor.getState()
  const to: Place = { mapId: view.mapId, sight: { center: view.center, width: 2 * view.span } }
  const camera = editor.cameras[editor.mapId]
  if (editor.viewport.width === 0 || editor.viewport.height === 0) return
  // framed clear of the minimap and the tour card, from the start of the flight so that it doesn't jump
  const area = clearView()
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const course = camera && !still ? flight(currentDoc(), { mapId: editor.mapId, sight: sightIn(camera, area) }, to) : null
  if (!course || !Number.isFinite(course.length) || course.length < 1e-3) {
    place(to, area)
    return
  }
  const ms = Math.min(FLIGHT_MOST_MS, Math.max(FLIGHT_LEAST_MS, course.length * FLIGHT_MS))
  const start = performance.now()
  let shown: { mapId: string; camera: Camera } | null = null
  const step = (now: number) => {
    const e = useEditor.getState()
    if (shown && (e.mapId !== shown.mapId || e.cameras[shown.mapId] !== shown.camera)) {
      flying = null
      return
    }
    const t = Math.min(1, (now - start) / ms)
    const at = course.at(easeInOut(t))
    shown = { mapId: at.mapId, camera: place(at, area) }
    flying = t < 1 ? requestAnimationFrame(step) : null
  }
  flying = requestAnimationFrame(step)
}
