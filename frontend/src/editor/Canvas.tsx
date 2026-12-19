import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { elementBounds } from '../model/bounds'
import { circleRect, rectPolygon, rectsIntersect, unionRects, type Rect } from '../model/geometry'
import { getMap } from '../model/selectors'
import type { MapDoc, Point } from '../model/types'
import { isShown } from '../model/visibility'
import { DefPrefix, useDefId } from '../render/ids'
import { MapView } from '../render/MapView'
import { FilledShape } from '../render/FilledShape'
import { edgeColor } from '../render/paint'
import { useDoc } from '../store/document'
import { clampZoom, useEditor, zoomAt, type Camera } from '../store/editor'
import { Affordances } from '../explore/Affordances'
import { Breadcrumb } from '../explore/Breadcrumb'
import { crossByZoom } from '../explore/navigation'
import { ExploreOverlay } from '../explore/ExploreOverlay'
import { useReachResult, useRouteResult } from '../explore/useRouteResult'
import { useExplore } from '../store/explore'
import { LinkPicker } from './LinkPicker'
import { Overlay } from './Overlay'
import { usePointer } from './usePointer'

interface Size {
  width: number
  height: number
}

function useSize(ref: React.RefObject<Element | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/** What a map holds, its frame included: a submap is fitted with its frame in view. */
export function contentBounds(map: MapDoc): Rect | null {
  const frame = map.parent?.frame
  return unionRects([...map.elements.flatMap((e) => elementBounds(map, e) ?? []), ...(frame ? [circleRect(frame.center, frame.radius)] : [])])
}

export function fitCamera(bounds: Rect | null, size: Size, padding = 80): Camera {
  if (!bounds || bounds.w === 0 || bounds.h === 0) {
    return { x: -size.width / 2, y: -size.height / 2, zoom: 1 }
  }
  const zoom = clampZoom(
    Math.min((size.width - 2 * padding) / bounds.w, (size.height - 2 * padding) / bounds.h, 2),
  )
  return {
    zoom,
    x: bounds.x + bounds.w / 2 - size.width / 2 / zoom,
    y: bounds.y + bounds.h / 2 - size.height / 2 / zoom,
  }
}

/** The area the map background covers: the content plus a margin, never smaller than a default poster. */
export function posterRect(map: MapDoc): Rect {
  const base = { x: -800, y: -600, w: 1600, h: 1200 }
  const r = unionRects([base, ...(contentBounds(map) ? [contentBounds(map)!] : [])])!
  const margin = 300
  return { x: r.x - margin, y: r.y - margin, w: r.w + 2 * margin, h: r.h + 2 * margin }
}

export function Canvas() {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const map = getMap(doc, mapId)
  const svgRef = useRef<SVGSVGElement>(null)
  const size = useSize(svgRef)
  const storedCamera = useEditor((s) => s.cameras[mapId])

  useEffect(() => {
    useEditor.getState().setViewport(size.width, size.height)
  }, [size])

  // e.g. an undo removed the map being shown
  useEffect(() => {
    if (!map) useEditor.getState().setMap(doc.rootMapId)
  }, [map, doc.rootMapId])

  useEffect(() => {
    if (!storedCamera && map && size.width > 0) {
      useEditor.getState().setCamera(mapId, fitCamera(contentBounds(map), size))
    }
  }, [storedCamera, map, mapId, size])

  if (!map) return <div className="canvas-empty muted">Map not found.</div>
  return (
    <div className="canvas-wrap">
      <svg ref={svgRef} className="canvas" data-testid="canvas">
        {storedCamera && <CanvasContent svgRef={svgRef} size={size} map={map} camera={storedCamera} />}
      </svg>
      <Breadcrumb />
      <LinkPicker />
    </div>
  )
}

interface ContentProps {
  svgRef: React.RefObject<SVGSVGElement | null>
  size: Size
  map: MapDoc
  camera: Camera
}

function CanvasContent({ svgRef, size, map, camera }: ContentProps) {
  const doc = useDoc()
  const tool = useEditor((s) => s.tool)
  const mode = useEditor((s) => s.mode)
  const selection = useEditor((s) => s.selection)
  const route = useRouteResult()
  const reach = useReachResult()
  const avoid = useExplore((s) => s.route.avoid)
  const loreId = useExplore((s) => s.loreId)
  // exploring always shows the map as its zoom ranges say
  const showAll = useEditor((s) => s.mode === 'edit' && s.showAllZoomLevels)
  const spaceDown = useRef(false)
  const poster = useMemo(() => posterRect(map), [map])

  const cameraRef = useRef(camera)
  cameraRef.current = camera
  const setCamera = (next: Camera) => useEditor.getState().setCamera(map.id, next)

  const toScreen = (e: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const s = toScreen(e)
    const c = cameraRef.current
    return { x: c.x + s.x / c.zoom, y: c.y + s.y / c.zoom }
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const c = cameraRef.current
      const unit = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) {
        const delta = Math.max(-50, Math.min(50, e.deltaY * unit))
        const rect = svg.getBoundingClientRect()
        const at = { x: e.clientX - rect.left, y: e.clientY - rect.top }
        const next = zoomAt(c, at, Math.exp(-delta * 0.01))
        // far enough in, or out, the view goes on in the submap or in the parent map
        const focus = { x: next.x + at.x / next.zoom, y: next.y + at.y / next.zoom }
        if (delta !== 0 && crossByZoom(map.id, next, delta < 0, focus)) return
        setCamera(next)
      } else {
        setCamera({ ...c, x: c.x + (e.deltaX * unit) / c.zoom, y: c.y + (e.deltaY * unit) / c.zoom })
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        spaceDown.current = e.type === 'keydown'
      }
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      svg.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
    // the handlers read the camera through a ref, so they only depend on the map
  }, [svgRef, map.id])

  /** Elements a marquee can select: on usable layers and shown at this zoom. */
  const selectableIn = (rect: Rect): string[] => {
    const layers = new Map(map.layers.map((l) => [l.id, l]))
    return map.elements
      .filter((e) => {
        const layer = layers.get(e.layerId)
        if (!layer || layer.locked || !isShown(layer, e, camera.zoom, showAll)) return false
        const bounds = elementBounds(map, e) ?? domBounds(svgRef.current, e.id)
        return bounds !== null && rectsIntersect(rect, bounds)
      })
      .map((e) => e.id)
  }

  const { ui, handlers } = usePointer({
    map,
    toWorld,
    toScreen,
    camera: () => cameraRef.current,
    setCamera,
    spaceDown: () => spaceDown.current,
    selectableIn,
  })

  return (
    <DefPrefix.Provider value={`map-${map.id}`}>
      <rect width="100%" height="100%" fill={edgeColor(map.background)} />
      <g
        transform={`scale(${camera.zoom}) translate(${-camera.x} ${-camera.y})`}
        className={mode === 'explore' ? 'tool-explore' : `tool-${tool}`}
        {...handlers}
      >
        {/* catches pointer events on empty space anywhere in view */}
        <rect
          x={camera.x}
          y={camera.y}
          width={size.width / camera.zoom}
          height={size.height / camera.zoom}
          fill="transparent"
        />
        {/* what a PNG export draws (see export/png.ts) */}
        <g data-export="">
          <Background map={map} rect={poster} />
          <g data-export-content="">
            <MapView doc={doc} map={map} zoom={camera.zoom} ignoreZoom={showAll} previews />
          </g>
        </g>
        <Affordances map={map} zoom={camera.zoom} ignoreZoom={showAll} />
        {mode === 'edit' ? (
          <Overlay map={map} selection={selection} zoom={camera.zoom} marquee={ui.marquee} linkPreview={ui.linkPreview} />
        ) : (
          <ExploreOverlay map={map} ctx={doc} zoom={camera.zoom} route={route} reach={reach} avoid={avoid} loreId={loreId} />
        )}
      </g>
    </DefPrefix.Provider>
  )
}

export function Background({ map, rect }: { map: MapDoc; rect: Rect }) {
  const id = useDefId()('background')
  const outline = useMemo(() => rectPolygon(rect), [rect])
  return (
    <FilledShape
      id={id}
      fill={map.background}
      area={rect}
      outline={outline}
      shape={(paint, filter) => <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={paint} filter={filter} />}
    />
  )
}

function domBounds(svg: SVGSVGElement | null, id: string): Rect | null {
  const node = svg?.querySelector(`[data-id="${CSS.escape(id)}"]`)
  if (!(node instanceof SVGGraphicsElement)) return null
  const box = node.getBBox()
  return { x: box.x, y: box.y, w: box.width, h: box.height }
}
