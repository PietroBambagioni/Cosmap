import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { boundsIndex, contentBounds, elementBounds } from '../model/bounds'
import { clearArea } from '../model/clearArea'
import { rectPolygon, rectsIntersect, unionRects, type Rect } from '../model/geometry'
import { getMap } from '../model/selectors'
import type { MapDoc, Point } from '../model/types'
import { isShown } from '../model/visibility'
import { DefPrefix, useDefId } from '../render/ids'
import { MapView } from '../render/MapView'
import { Motion, type MotionWatch } from '../render/motion'
import { FilledShape } from '../render/FilledShape'
import { edgeColor } from '../render/paint'
import { useDoc } from '../store/document'
import { clampZoom, useEditor, zoomAt, type Camera } from '../store/editor'
import { Affordances } from '../explore/Affordances'
import { Breadcrumb } from '../explore/Breadcrumb'
import { TourCard } from '../explore/TourCard'
import { crossByZoom } from '../explore/navigation'
import { ExploreOverlay } from '../explore/ExploreOverlay'
import { MetricOverlay } from '../explore/MetricOverlay'
import { useMetricView, useReachResult, useRouteResult } from '../explore/useRouteResult'
import { useExplore } from '../store/explore'
import { canvasCovers, domBounds } from './domBounds'
import { LinkPicker } from './LinkPicker'
import { Minimap } from './Minimap'
import { Overlay } from './Overlay'
import { usePointer } from './usePointer'

interface Size {
  width: number
  height: number
}

/** The size of an element, followed from one element to the next: the canvas's svg is a new one after "Map not found". */
function useSize(element: Element | null): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return size
}

/**
 * The camera that shows `bounds` whole, `padding` pixels in from the edges of the view (fewer on a small canvas, a
 * phone's) and clear of `covers` (what lies over the canvas, in its pixels).
 */
export function fitCamera(
  bounds: Rect | null,
  size: Size,
  covers: readonly Rect[] = [],
  padding = Math.min(80, Math.round(Math.min(size.width, size.height) * 0.08)),
): Camera {
  if (!bounds || bounds.w === 0 || bounds.h === 0) {
    return { x: -size.width / 2, y: -size.height / 2, zoom: 1 }
  }
  const zoomIn = (area: Rect) => clampZoom(Math.min(area.w / bounds.w, area.h / bounds.h, 2))
  const inner = { x: padding, y: padding, w: size.width - 2 * padding, h: size.height - 2 * padding }
  const area = clearArea(inner, covers, zoomIn)
  const zoom = zoomIn(area)
  return {
    zoom,
    x: bounds.x + bounds.w / 2 - (area.x + area.w / 2) / zoom,
    y: bounds.y + bounds.h / 2 - (area.y + area.h / 2) / zoom,
  }
}

/** The area the map background covers: the content plus a margin, never smaller than a default poster. */
export function posterRect(map: MapDoc, bounds = contentBounds(map)): Rect {
  const base = { x: -800, y: -600, w: 1600, h: 1200 }
  const r = unionRects([base, ...(bounds ? [bounds] : [])])!
  const margin = 300
  return { x: r.x - margin, y: r.y - margin, w: r.w + 2 * margin, h: r.h + 2 * margin }
}

export function Canvas() {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const map = getMap(doc, mapId)
  const [svg, setSvg] = useState<SVGSVGElement | null>(null)
  const size = useSize(svg)
  const storedCamera = useEditor((s) => s.cameras[mapId])
  const exploring = useEditor((s) => s.mode === 'explore')
  const playing = useExplore((s) => s.playing)
  // the flowing dashes, in an SVG of their own over the map: animating them repaints that layer, not the map under it
  const [flowLayer, setFlowLayer] = useState<SVGGElement | null>(null)
  const motion = useMemo(
    (): MotionWatch | null =>
      exploring
        ? {
            layer: flowLayer,
            subscribe: useEditor.subscribe,
            view: () => {
              const { cameras, viewport } = useEditor.getState()
              const at = cameras[mapId]
              return at ? { rect: { x: at.x, y: at.y, w: viewport.width / at.zoom, h: viewport.height / at.zoom }, zoom: at.zoom } : null
            },
          }
        : null,
    [exploring, flowLayer, mapId],
  )

  useEffect(() => {
    useEditor.getState().setViewport(size.width, size.height)
  }, [size])

  // e.g. an undo removed the map being shown
  useEffect(() => {
    if (!map) useEditor.getState().setMap(doc.rootMapId)
  }, [map, doc.rootMapId])

  const bounds = useMemo(() => (map ? contentBounds(map) : null), [map])
  // the zoom the map is fitted whole at, which says what the minimap shows
  const overviewZoom = useMemo(() => fitCamera(bounds, size).zoom, [bounds, size])

  useEffect(() => {
    if (!storedCamera && map && size.width > 0) {
      useEditor.getState().setCamera(mapId, fitCamera(bounds, size, canvasCovers()))
    }
  }, [storedCamera, map, mapId, size, bounds])

  if (!map) return <div className="canvas-empty muted">Map not found.</div>
  return (
    <div className={playing ? 'canvas-wrap' : 'canvas-wrap motion-paused'}>
      <svg
        ref={setSvg}
        className="canvas"
        data-testid="canvas"
        tabIndex={0}
        aria-label={`Map: ${map.name}`}
        // focused by a click, it shows no ring even once keys are pressed (a shortcut, Space to pan); tabbed to, it does
        onPointerDown={(e) => e.currentTarget.setAttribute('data-pointer-focus', '')}
        onBlur={(e) => e.currentTarget.removeAttribute('data-pointer-focus')}
      >
        {storedCamera && <CanvasContent svg={svg} bounds={bounds} size={size} map={map} camera={storedCamera} motion={motion} />}
      </svg>
      {!exploring && map.elements.length === 0 && <p className="canvas-hint">Pick the World tool (W) and click to place a world</p>}
      {exploring && storedCamera && (
        <svg className="flow-layer" aria-hidden="true">
          <g ref={setFlowLayer} transform={`scale(${storedCamera.zoom}) translate(${-storedCamera.x} ${-storedCamera.y})`} />
        </svg>
      )}
      <Breadcrumb />
      <Minimap map={map} bounds={bounds} overviewZoom={overviewZoom} />
      {exploring && <TourCard />}
      <LinkPicker />
    </div>
  )
}

interface ContentProps {
  svg: SVGSVGElement | null
  /** What the map holds (see `contentBounds`). */
  bounds: Rect | null
  size: Size
  map: MapDoc
  camera: Camera
  /** How the map is watched for its motion, in Explore mode. */
  motion: MotionWatch | null
}

function CanvasContent({ svg, bounds, size, map, camera, motion }: ContentProps) {
  const doc = useDoc()
  const tool = useEditor((s) => s.tool)
  const mode = useEditor((s) => s.mode)
  const selection = useEditor((s) => s.selection)
  const route = useRouteResult()
  const reach = useReachResult()
  const metricView = useMetricView()
  const avoid = useExplore((s) => s.route.avoid)
  const loreId = useExplore((s) => s.loreId)
  const keepLabels = useMemo(() => (mode === 'edit' ? selection : loreId ? [loreId] : []), [mode, selection, loreId])
  // exploring always shows the map as its zoom ranges say
  const showAll = useEditor((s) => s.mode === 'edit' && s.showAllZoomLevels)
  const spaceDown = useRef(false)
  const poster = useMemo(() => posterRect(map, bounds), [map, bounds])

  const cameraRef = useRef(camera)
  cameraRef.current = camera
  const setCamera = (next: Camera) => useEditor.getState().setCamera(map.id, next)

  const toScreen = (e: { clientX: number; clientY: number }): Point => {
    const rect = svg!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const s = toScreen(e)
    const c = cameraRef.current
    return { x: c.x + s.x / c.zoom, y: c.y + s.y / c.zoom }
  }

  useEffect(() => {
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
  }, [svg, map.id])

  /** Elements a marquee can select: on usable layers and shown at this zoom. */
  const selectableIn = (rect: Rect): string[] => {
    const layers = new Map(map.layers.map((l) => [l.id, l]))
    const index = boundsIndex(map)
    return map.elements
      .filter((e) => {
        const layer = layers.get(e.layerId)
        if (!layer || layer.locked || !isShown(layer, e, camera.zoom, showAll)) return false
        const bounds = elementBounds(map, e, index) ?? domBounds(svg, e.id)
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
            <Motion.Provider value={motion}>
              <MapView doc={doc} map={map} zoom={camera.zoom} ignoreZoom={showAll} previews keepLabels={keepLabels} />
            </Motion.Provider>
          </g>
        </g>
        <Affordances map={map} zoom={camera.zoom} ignoreZoom={showAll} />
        {mode === 'edit' ? (
          <Overlay map={map} selection={selection} zoom={camera.zoom} marquee={ui.marquee} linkPreview={ui.linkPreview} />
        ) : (
          <>
            {metricView && <MetricOverlay doc={doc} map={map} view={metricView} zoom={camera.zoom} />}
            <ExploreOverlay map={map} ctx={doc} zoom={camera.zoom} route={route} reach={reach} avoid={avoid} loreId={loreId} />
            {(metricView || route || reach) && <MapView doc={doc} map={map} zoom={camera.zoom} ignoreZoom={showAll} keepLabels={keepLabels} labelsOnly />}
          </>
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
