import { create } from 'zustand'
import type { PathNode } from '../model/types'

export type Tool = 'select' | 'pan' | 'world' | 'link' | 'region' | 'ornament' | 'image' | 'text'
export type Mode = 'edit' | 'explore'

/** `x, y` is the world point at the viewport's top-left corner. */
export interface Camera {
  x: number
  y: number
  zoom: number
}

/** A link drawn from a world of the map shown to another map: which world of that map it joins is asked. */
export interface LinkPick {
  sourceId: string
  /** The map whose worlds are offered. */
  mapId: string
  /** Where the question opens, in canvas pixels. */
  at: { x: number; y: number }
}

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 20

interface EditorState {
  mapId: string
  mode: Mode
  tool: Tool
  activeLayerId: string | null
  selection: string[]
  cameras: Record<string, Camera>
  showAllZoomLevels: boolean
  viewport: { width: number; height: number }
  /** An element whose main field the inspector should focus once, e.g. a just-placed text. */
  focusRequest: string | null
  /** The nodes placed so far by the pen tool, or null when no path is being drawn. */
  pen: PathNode[] | null
  linkPick: LinkPick | null
}

interface EditorActions {
  reset: (rootMapId: string) => void
  setMap: (mapId: string) => void
  setMode: (mode: Mode) => void
  setTool: (tool: Tool) => void
  setActiveLayer: (layerId: string | null) => void
  select: (ids: string[]) => void
  toggleSelected: (id: string) => void
  setCamera: (mapId: string, camera: Camera) => void
  /** Forget the camera so the canvas fits the map again. */
  resetCamera: (mapId: string) => void
  setViewport: (width: number, height: number) => void
  requestFocus: (id: string | null) => void
  setPen: (nodes: PathNode[] | null) => void
  setLinkPick: (pick: LinkPick | null) => void
  setShowAllZoomLevels: (value: boolean) => void
}

export const useEditor = create<EditorState & EditorActions>()((set) => ({
  mapId: '',
  mode: 'edit',
  tool: 'select',
  activeLayerId: null,
  selection: [],
  cameras: {},
  showAllZoomLevels: false,
  viewport: { width: 0, height: 0 },
  focusRequest: null,
  pen: null,
  linkPick: null,
  reset: (rootMapId) =>
    set({ mapId: rootMapId, mode: 'edit', tool: 'select', activeLayerId: null, selection: [], cameras: {}, pen: null, linkPick: null }),
  setMap: (mapId) => set({ mapId, selection: [], activeLayerId: null, pen: null, linkPick: null }),
  setMode: (mode) => set({ mode, selection: [], tool: 'select', pen: null, linkPick: null }),
  setTool: (tool) => set({ tool, pen: null, linkPick: null }),
  setActiveLayer: (activeLayerId) => set({ activeLayerId }),
  select: (selection) => set({ selection }),
  toggleSelected: (id) =>
    set((s) => ({ selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id] })),
  setCamera: (mapId, camera) => set((s) => ({ cameras: { ...s.cameras, [mapId]: camera } })),
  resetCamera: (mapId) =>
    set((s) => {
      const { [mapId]: _dropped, ...rest } = s.cameras
      return { cameras: rest }
    }),
  setViewport: (width, height) => set({ viewport: { width, height } }),
  requestFocus: (focusRequest) => set({ focusRequest }),
  setPen: (pen) => set({ pen }),
  setLinkPick: (linkPick) => set({ linkPick }),
  setShowAllZoomLevels: (showAllZoomLevels) => set({ showAllZoomLevels }),
}))

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Zoom by `factor` keeping the world point under `screen` (viewport pixels) fixed. */
export function zoomAt(camera: Camera, screen: { x: number; y: number }, factor: number): Camera {
  const zoom = clampZoom(camera.zoom * factor)
  const worldX = camera.x + screen.x / camera.zoom
  const worldY = camera.y + screen.y / camera.zoom
  return { zoom, x: worldX - screen.x / zoom, y: worldY - screen.y / zoom }
}

type ScreenPoint = { x: number; y: number }

/**
 * Where two fingers that went down at `from` and are now at `to` (viewport pixels) take the view from `start`: zoomed
 * by how much they spread apart, and with the world point that was midway between them still midway between them.
 */
export function pinchCamera(start: Camera, from: readonly [ScreenPoint, ScreenPoint], to: readonly [ScreenPoint, ScreenPoint]): Camera {
  const spread = (p: readonly [ScreenPoint, ScreenPoint]) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)
  const mid = (p: readonly [ScreenPoint, ScreenPoint]) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 })
  const before = spread(from)
  const zoom = clampZoom(before > 0 ? (start.zoom * spread(to)) / before : start.zoom)
  const [m0, m1] = [mid(from), mid(to)]
  return { zoom, x: start.x + m0.x / start.zoom - m1.x / zoom, y: start.y + m0.y / start.zoom - m1.y / zoom }
}
