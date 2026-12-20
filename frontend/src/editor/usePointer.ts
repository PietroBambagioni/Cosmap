import { useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { addElement, translateElements } from '../model/commands'
import { newOrnament, newText, newWorld } from '../model/factory'
import { unit } from '../model/bezier'
import { add, distance, rectFromPoints, scale, sub, type Rect } from '../model/geometry'
import { newId } from '../model/ids'
import { endHandleTo, insertVia, toggleEndTangent, toggleSmooth } from '../model/linkEdits'
import { linkNodes, type Circle } from '../model/linkPath'
import { insertNode, removeNode, toggleSmoothNode } from '../model/pathEdits'
import type { MapDoc, PathNode, Point } from '../model/types'
import { useDocument, type DocDraft } from '../store/document'
import { pinchCamera, useEditor, type Camera, type Tool } from '../store/editor'
import { crossByZoom, goToMap } from '../explore/navigation'
import { findElement } from '../model/selectors'
import { currentDoc } from '../store/document'
import { useExplore } from '../store/explore'
import { finishPen, placeImage } from './actions'
import { editableIds, isEditable, linkWorlds, targetLayerId } from './tools'

type Drag =
  | { type: 'pan'; start: Point; camera: Camera }
  | { type: 'explore'; start: Point; camera: Camera; hit: string | null; moved: boolean; slop: number }
  | { type: 'move'; gesture: string; last: Point; ids: string[]; hit: string; moved: boolean; additive: boolean }
  | { type: 'marquee'; start: Point; current: Point; base: string[] }
  | { type: 'radius'; gesture: string; worldId: string }
  | { type: 'link'; sourceId: string; from: Point }
  | { type: 'via'; gesture: string; linkId: string; index: number }
  | { type: 'via-handle'; gesture: string; linkId: string; index: number; side: 'in' | 'out'; mirror: boolean }
  | { type: 'end-tangent'; gesture: string; linkId: string; end: 'source' | 'target' }
  | { type: 'node'; gesture: string; id: string; index: number }
  | { type: 'node-handle'; gesture: string; id: string; index: number; side: 'in' | 'out'; mirror: boolean }
  | { type: 'pen'; index: number }
  | { type: 'ornament-radius'; gesture: string; id: string }
  | { type: 'ornament-angle'; gesture: string; id: string; end: 'start' | 'end' }
  | { type: 'frame-radius'; gesture: string; mapId: string }
  | { type: 'door'; gesture: string; linkId: string; end: 'source' | 'target'; start: Point; moved: boolean; mapId: string; worldId: string }
  | { type: 'pinch'; pointers: [number, number]; start: [Point, Point]; camera: Camera }

type DraftElement = DocDraft['maps'][number]['elements'][number]
type DraftLink = Extract<DraftElement, { kind: 'link' }>

function draftElement(d: DocDraft, id: string): DraftElement | undefined {
  for (const map of d.maps) {
    const found = map.elements.find((e) => e.id === id)
    if (found) return found
  }
  return undefined
}

/** Edit a link with its current anchors and end circles at hand. */
function editLink(
  linkId: string,
  gesture: string | undefined,
  edit: (link: DraftLink, path: { nodes: PathNode[]; source: Circle; target: Circle }) => void,
) {
  useDocument.getState().apply((d) => {
    const link = draftElement(d, linkId)
    if (link?.kind !== 'link') return
    const source = draftElement(d, link.source.worldId)
    const target = draftElement(d, link.target.worldId)
    if (source?.kind !== 'world' || target?.kind !== 'world') return
    edit(link, { nodes: linkNodes(link, source, target), source, target })
  }, gesture)
}

/** Edit the free path of an element: a region's outline, or the path a text or group label follows. */
function editPath(id: string, gesture: string | undefined, edit: (nodes: PathNode[], closed: boolean, minNodes: number) => void) {
  useDocument.getState().apply((d) => {
    const element = draftElement(d, id)
    if (element?.kind === 'region') edit(element.nodes, true, 3)
    else if (element?.kind === 'text' && element.placement.type === 'path') edit(element.placement.nodes, false, 2)
    else if (element?.kind === 'group' && element.label.placement.type === 'path') edit(element.label.placement.nodes, false, 2)
  }, gesture)
}

function editOrnament(id: string, gesture: string, edit: (o: Extract<DraftElement, { kind: 'ornament' }>) => void) {
  useDocument.getState().apply((d) => {
    const element = draftElement(d, id)
    if (element?.kind === 'ornament') edit(element)
  }, gesture)
}

/** Degrees clockwise from 12 o'clock, in [0, 360). */
function angleOf(center: Point, p: Point): number {
  const a = (Math.atan2(p.x - center.x, -(p.y - center.y)) * 180) / Math.PI
  return (a + 360) % 360
}

/** Snap to 15° steps unless `free`. */
const snapAngle = (a: number, free: boolean) => (free ? Math.round(a * 10) / 10 : Math.round(a / 15) * 15)

/** How far a press may wander, in screen pixels, and still be a click: a finger wanders more than a mouse. */
const CLICK_SLOP = { mouse: 4, touch: 10 }

/** The tools that put an element down where the map is clicked (or, with Enter, at the view's centre). */
export const PLACING_TOOLS: ReadonlySet<Tool> = new Set(['world', 'ornament', 'text', 'image'])

/**
 * Put down what a placing tool makes, centred on `p`, as a click there does. The new element is selected, and its id
 * returned; null when nothing was put down yet (an image waits for its file to be chosen).
 */
export function placeWithTool(map: MapDoc, tool: Tool, p: Point, zoom: number, gesture?: string): string | null {
  const editor = useEditor.getState()
  const layerId = targetLayerId(map, editor.activeLayerId)
  if (!layerId || !PLACING_TOOLS.has(tool)) return null
  if (tool === 'image') {
    void placeImage(map.id, layerId, p, zoom)
    return null
  }
  const element = tool === 'world' ? newWorld(layerId, p) : tool === 'ornament' ? newOrnament(layerId, p, 150) : newText(layerId, p)
  useDocument.getState().apply((d) => addElement(d, map.id, element), gesture)
  editor.select([element.id])
  if (element.kind === 'text') editor.requestFocus(element.id)
  return element.id
}

export interface PointerUi {
  marquee: Rect | null
  linkPreview: { from: Point; to: Point } | null
}

interface Options {
  map: MapDoc
  toWorld: (e: { clientX: number; clientY: number }) => Point
  toScreen: (e: { clientX: number; clientY: number }) => Point
  camera: () => Camera
  setCamera: (camera: Camera) => void
  spaceDown: () => boolean
  selectableIn: (rect: Rect) => string[]
}

/** Pointer handling for the canvas: tools, selection, dragging and handles. */
export function usePointer({ map, toWorld, toScreen, camera, setCamera, spaceDown, selectableIn }: Options) {
  const drag = useRef<Drag | null>(null)
  /** Where each pointer down on the map is, in screen pixels: two of them make a pinch. */
  const down = useRef(new Map<number, Point>())
  const [ui, setUi] = useState<PointerUi>({ marquee: null, linkPreview: null })

  const hitAt = (e: { clientX: number; clientY: number }) =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-id]')?.getAttribute('data-id') ?? null
  const elementIn = (id: string | null) => (id ? map.elements.find((el) => el.id === id) : undefined)

  const startHandleDrag = (handle: Element, altKey: boolean): Drag | null => {
    const kind = handle.getAttribute('data-handle')
    const index = Number(handle.getAttribute('data-index'))
    const linkId = handle.closest('[data-link]')?.getAttribute('data-link') ?? ''
    const pathId = handle.closest('[data-path]')?.getAttribute('data-path') ?? ''
    const gesture = newId('g')
    switch (kind) {
      case 'radius':
        return { type: 'radius', gesture, worldId: handle.getAttribute('data-target')! }
      case 'via':
        if (altKey) {
          editLink(linkId, undefined, (link) => void link.via.splice(index, 1))
          return null
        }
        return { type: 'via', gesture, linkId, index }
      case 'via-in':
      case 'via-out':
        return { type: 'via-handle', gesture, linkId, index, side: kind === 'via-in' ? 'in' : 'out', mirror: !altKey }
      case 'mid': {
        let inserted = -1
        editLink(linkId, gesture, (link, { nodes }) => {
          inserted = insertVia(link, nodes, index)
        })
        return inserted >= 0 ? { type: 'via', gesture, linkId, index: inserted } : null
      }
      case 'end-tangent':
        return { type: 'end-tangent', gesture, linkId, end: handle.getAttribute('data-end') as 'source' | 'target' }
      case 'node':
        if (altKey) {
          editPath(pathId, undefined, (nodes, _closed, min) => void removeNode(nodes, index, min))
          return null
        }
        return { type: 'node', gesture, id: pathId, index }
      case 'node-in':
      case 'node-out':
        return { type: 'node-handle', gesture, id: pathId, index, side: kind === 'node-in' ? 'in' : 'out', mirror: !altKey }
      case 'node-mid': {
        let inserted = -1
        editPath(pathId, gesture, (nodes, closed) => {
          inserted = insertNode(nodes, closed, index)
        })
        return inserted >= 0 ? { type: 'node', gesture, id: pathId, index: inserted } : null
      }
      case 'ornament-radius':
        return { type: 'ornament-radius', gesture, id: handle.getAttribute('data-target')! }
      case 'ornament-start':
      case 'ornament-end':
        return { type: 'ornament-angle', gesture, id: handle.getAttribute('data-target')!, end: kind === 'ornament-start' ? 'start' : 'end' }
      case 'frame-radius':
        return { type: 'frame-radius', gesture, mapId: map.id }
      default:
        return null
    }
  }

  const onPointerDown = (e: ReactPointerEvent<SVGGElement>) => {
    const editor = useEditor.getState()
    const tool = editor.tool
    // the first pointer of a gesture: any left from an earlier one lost its way up
    if (e.isPrimary) down.current.clear()
    down.current.set(e.pointerId, toScreen(e))
    if (down.current.size >= 2) {
      // a second finger: what the first began gives way to a pinch, which zooms and pans; a third is ignored
      if (down.current.size === 2) {
        const [[idA, a], [idB, b]] = [...down.current] as [[number, Point], [number, Point]]
        drag.current = { type: 'pinch', pointers: [idA, idB], start: [a, b], camera: camera() }
        setUi({ marquee: null, linkPreview: null })
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      return
    }
    if (e.button === 2) {
      // right click puts the tool down: a path in progress is finished (undoable, like Enter), then back to the arrow
      if (editor.mode === 'edit' && !drag.current) {
        if (editor.pen) finishPen()
        useEditor.getState().setTool('select')
      }
      return
    }
    if (e.button === 1 || (e.button === 0 && (tool === 'pan' || spaceDown()))) {
      drag.current = { type: 'pan', start: toScreen(e), camera: camera() }
    } else if (e.button === 0) {
      const p = toWorld(e)
      const target = e.target as Element
      const enter = target.closest('[data-enter]')?.getAttribute('data-enter')
      const exit = target.closest('[data-exit-map]')
      if (enter) {
        goToMap(enter)
        return
      }
      const door = exit?.closest('[data-door]')
      if (door && editor.mode === 'edit') {
        const linkId = door.getAttribute('data-door') ?? ''
        const end = door.getAttribute('data-end') === 'target' ? 'target' : 'source'
        if (e.altKey) {
          // the door goes back to where the other end lies
          editLink(linkId, undefined, (link) => void (link[end === 'source' ? 'sourceHandle' : 'targetHandle'] = null))
          return
        }
        const mapId = exit!.getAttribute('data-exit-map') ?? ''
        const worldId = exit!.getAttribute('data-exit-world') ?? ''
        drag.current = { type: 'door', gesture: newId('g'), linkId, end, start: toScreen(e), moved: false, mapId, worldId }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
      if (exit) {
        const worldId = exit.getAttribute('data-exit-world') ?? ''
        goToMap(exit.getAttribute('data-exit-map') ?? '', worldId)
        if (editor.mode === 'edit') useEditor.getState().select([worldId])
        return
      }
      if (editor.mode === 'explore') {
        const hit = target.closest('[data-id]')?.getAttribute('data-id') ?? null
        const slop = e.pointerType === 'touch' ? CLICK_SLOP.touch : CLICK_SLOP.mouse
        drag.current = { type: 'explore', start: toScreen(e), camera: camera(), hit, moved: false, slop }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
      const handle = target.closest('[data-handle]')
      const hit = elementIn(target.closest('[data-id]')?.getAttribute('data-id') ?? null)
      if (handle) {
        drag.current = startHandleDrag(handle, e.altKey)
      } else if (PLACING_TOOLS.has(tool)) {
        const gesture = newId('g')
        const id = placeWithTool(map, tool, p, camera().zoom, gesture)
        // a new ornament's radius is dragged out from its center
        if (id && tool === 'ornament') drag.current = { type: 'ornament-radius', gesture, id }
      } else if (tool === 'region') {
        const pen = editor.pen ?? []
        const first = pen[0]
        if (first && pen.length >= 3 && distance(first, p) * camera().zoom <= 8) {
          finishPen()
          return
        }
        editor.setPen([...pen, { x: p.x, y: p.y, handleIn: null, handleOut: null }])
        drag.current = { type: 'pen', index: pen.length }
      } else if (tool === 'link') {
        if (hit?.kind !== 'world') return
        drag.current = { type: 'link', sourceId: hit.id, from: hit.center }
        setUi((u) => ({ ...u, linkPreview: { from: hit.center, to: p } }))
      } else if (hit && isEditable(map, hit.layerId)) {
        // Shift, ⌘ or Ctrl add to the selection and take away from it
        const additive = e.shiftKey || e.metaKey || e.ctrlKey
        let ids = editor.selection
        if (additive) {
          editor.toggleSelected(hit.id)
          ids = useEditor.getState().selection
        } else if (!ids.includes(hit.id)) {
          editor.select([hit.id])
          ids = [hit.id]
        }
        // what lies on a layer locked or hidden since it was selected stays put
        drag.current = { type: 'move', gesture: newId('g'), last: p, ids: editableIds(map, ids), hit: hit.id, moved: false, additive }
      } else {
        const additive = e.shiftKey || e.metaKey || e.ctrlKey
        const base = additive ? editor.selection : []
        if (!additive) editor.select([])
        drag.current = { type: 'marquee', start: p, current: p, base }
      }
    } else {
      return
    }
    if (drag.current) e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGGElement>) => {
    if (down.current.has(e.pointerId)) down.current.set(e.pointerId, toScreen(e))
    const current = drag.current
    if (!current) return
    const { apply } = useDocument.getState()
    const p = toWorld(e)
    switch (current.type) {
      case 'pinch': {
        const a = down.current.get(current.pointers[0])
        const b = down.current.get(current.pointers[1])
        if (!a || !b) return
        const before = camera()
        const next = pinchCamera(current.camera, current.start, [a, b])
        // spread far enough, the fingers carry the view into a submap, or out to the parent map, as the wheel does
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const focus = { x: next.x + mid.x / next.zoom, y: next.y + mid.y / next.zoom }
        if (next.zoom !== before.zoom && crossByZoom(map.id, next, next.zoom > before.zoom, focus)) {
          drag.current = null
          return
        }
        setCamera(next)
        return
      }
      case 'pan':
      case 'explore': {
        const s = toScreen(e)
        if (current.type === 'explore' && !current.moved && distance(s, current.start) < current.slop) return
        if (current.type === 'explore') current.moved = true
        const c = current.camera
        setCamera({ ...c, x: c.x - (s.x - current.start.x) / c.zoom, y: c.y - (s.y - current.start.y) / c.zoom })
        return
      }
      case 'move': {
        const dx = p.x - current.last.x
        const dy = p.y - current.last.y
        if (dx === 0 && dy === 0) return
        current.last = p
        current.moved = true
        apply((d) => translateElements(d, current.ids, dx, dy), current.gesture)
        return
      }
      case 'radius':
        apply((d) => {
          const world = draftElement(d, current.worldId)
          if (world?.kind !== 'world') return
          const radius = Math.max(2, distance(world.center, p))
          const k = radius / world.radius
          world.label.dx *= k
          world.label.dy *= k
          world.radius = radius
        }, current.gesture)
        return
      case 'via':
        editLink(current.linkId, current.gesture, (link) => {
          const node = link.via[current.index]
          if (node) {
            node.x = p.x
            node.y = p.y
          }
        })
        return
      case 'via-handle':
        editLink(current.linkId, current.gesture, (link) => {
          const node = link.via[current.index]
          if (!node) return
          const handle = { x: p.x - node.x, y: p.y - node.y }
          const opposite = { x: -handle.x, y: -handle.y }
          if (current.side === 'in') {
            node.handleIn = handle
            if (current.mirror) node.handleOut = opposite
          } else {
            node.handleOut = handle
            if (current.mirror) node.handleIn = opposite
          }
        })
        return
      case 'end-tangent':
        editLink(current.linkId, current.gesture, (link, { source, target }) => {
          if (current.end === 'source') link.sourceHandle = endHandleTo(source, p)
          else link.targetHandle = endHandleTo(target, p)
        })
        return
      case 'node':
        editPath(current.id, current.gesture, (nodes) => {
          const node = nodes[current.index]
          if (node) {
            node.x = p.x
            node.y = p.y
          }
        })
        return
      case 'node-handle':
        editPath(current.id, current.gesture, (nodes) => {
          const node = nodes[current.index]
          if (!node) return
          const handle = { x: p.x - node.x, y: p.y - node.y }
          const opposite = { x: -handle.x, y: -handle.y }
          if (current.side === 'in') {
            node.handleIn = handle
            if (current.mirror) node.handleOut = opposite
          } else {
            node.handleOut = handle
            if (current.mirror) node.handleIn = opposite
          }
        })
        return
      case 'pen': {
        // dragging while placing a node pulls out symmetric handles
        const pen = useEditor.getState().pen
        const node = pen?.[current.index]
        if (!pen || !node) return
        const out = { x: p.x - node.x, y: p.y - node.y }
        const smooth = Math.hypot(out.x, out.y) * camera().zoom > 3
        const next = { ...node, handleOut: smooth ? out : null, handleIn: smooth ? { x: -out.x, y: -out.y } : null }
        useEditor.getState().setPen(pen.map((n, i) => (i === current.index ? next : n)))
        return
      }
      case 'ornament-radius':
        editOrnament(current.id, current.gesture, (o) => {
          o.radius = Math.max(4, distance(o.center, p))
        })
        return
      case 'ornament-angle':
        editOrnament(current.id, current.gesture, (o) => {
          const a = snapAngle(angleOf(o.center, p), e.altKey)
          // keep 0 < end - start <= 360, moving only the dragged end
          if (current.end === 'start') {
            let start = a
            while (start >= o.endAngle) start -= 360
            while (start < o.endAngle - 360) start += 360
            o.startAngle = start
          } else {
            let end = a
            while (end <= o.startAngle) end += 360
            while (end > o.startAngle + 360) end -= 360
            o.endAngle = end
          }
        })
        return
      case 'frame-radius':
        apply((d) => {
          const parent = d.maps.find((m) => m.id === current.mapId)?.parent
          if (parent) parent.frame.radius = Math.max(10, distance(parent.frame.center, p))
        }, current.gesture)
        return
      case 'door': {
        // a press that hardly moves is a click: it leads through the door
        if (!current.moved && distance(toScreen(e), current.start) < 4) return
        current.moved = true
        apply((d) => {
          const frame = d.maps.find((m) => m.id === map.id)?.parent?.frame
          const link = draftElement(d, current.linkId)
          const local = link?.kind === 'link' ? draftElement(d, link[current.end].worldId) : undefined
          if (!frame || link?.kind !== 'link' || local?.kind !== 'world') return
          // the door's place on the frame is the direction of the end handle: the line leaves the world that way
          const toward = unit(sub(p, frame.center))
          const at = add(frame.center, scale(toward, frame.radius))
          const handle = scale(toward, Math.max(20, Math.min(200, 0.4 * distance(at, local.center))))
          if (current.end === 'source') link.sourceHandle = handle
          else link.targetHandle = handle
        }, current.gesture)
        return
      }
      case 'link':
        setUi((u) => ({ ...u, linkPreview: { from: current.from, to: p } }))
        return
      case 'marquee':
        current.current = p
        setUi((u) => ({ ...u, marquee: rectFromPoints(current.start, p) }))
        return
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGGElement>) => {
    down.current.delete(e.pointerId)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    const current = drag.current
    // a pinch ends when one of its fingers lifts; the finger left on the map does nothing until it lifts too
    if (current?.type === 'pinch') {
      if (current.pointers.includes(e.pointerId)) drag.current = null
      return
    }
    drag.current = null
    if (!current) return
    const editor = useEditor.getState()
    if (current.type === 'explore' && !current.moved) {
      // a click: pick a world for the route, or open the lore of what was clicked
      const found = current.hit ? findElement(currentDoc(), current.hit) : undefined
      const explore = useExplore.getState()
      const kind = found?.element.kind
      if (explore.route.picking && kind === 'world') explore.pickWorld(found!.element.id)
      else explore.setLore(kind === 'world' || kind === 'link' || kind === 'group' || kind === 'region' ? found!.element.id : null)
    } else if (current.type === 'door' && !current.moved) {
      goToMap(current.mapId, current.worldId)
      useEditor.getState().select([current.worldId])
    } else if (current.type === 'move' && !current.moved && !current.additive) {
      // a plain click inside a multi-selection narrows it to the clicked element
      editor.select([current.hit])
    } else if (current.type === 'marquee') {
      setUi((u) => ({ ...u, marquee: null }))
      const rect = rectFromPoints(current.start, current.current)
      if (rect.w > 0 || rect.h > 0) editor.select([...new Set([...current.base, ...selectableIn(rect)])])
    } else if (current.type === 'link') {
      setUi((u) => ({ ...u, linkPreview: null }))
      // dropped on a way into another map (a submap's enter badge, a map of the trail): ask which of its worlds
      const dropped = document.elementFromPoint(e.clientX, e.clientY)
      const otherMap = dropped?.closest('[data-enter]')?.getAttribute('data-enter') ?? dropped?.closest('[data-link-map]')?.getAttribute('data-link-map')
      if (otherMap && otherMap !== map.id) {
        editor.setLinkPick({ sourceId: current.sourceId, mapId: otherMap, at: toScreen(e) })
        return
      }
      const target = elementIn(hitAt(e))
      const layerId = targetLayerId(map, editor.activeLayerId)
      if (target?.kind === 'world' && target.id !== current.sourceId && layerId) {
        linkWorlds(map, layerId, current.sourceId, { mapId: map.id, worldId: target.id })
      }
    }
  }

  const onDoubleClick = (e: ReactMouseEvent<SVGGElement>) => {
    const handle = (e.target as Element).closest('[data-handle]')
    const pathId = handle?.closest('[data-path]')?.getAttribute('data-path')
    if (handle && pathId && handle.getAttribute('data-handle') === 'node') {
      const index = Number(handle.getAttribute('data-index'))
      editPath(pathId, undefined, (nodes, closed) => toggleSmoothNode(nodes, closed, index))
      return
    }
    const linkId = handle?.closest('[data-link]')?.getAttribute('data-link')
    if (!handle || !linkId) return
    const kind = handle.getAttribute('data-handle')
    if (kind === 'via') {
      const index = Number(handle.getAttribute('data-index'))
      editLink(linkId, undefined, (link, { nodes }) => toggleSmooth(link, nodes, index))
    } else if (kind === 'end') {
      const end = handle.getAttribute('data-end') as 'source' | 'target'
      editLink(linkId, undefined, (link, { nodes }) => toggleEndTangent(link, nodes, end))
    }
  }

  // the right button is a tool switch on the canvas, not the browser's menu
  const onContextMenu = (e: ReactMouseEvent<SVGGElement>) => e.preventDefault()

  return { ui, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick, onContextMenu } }
}

