/** The side panel's width and whether it is folded away, remembered in this browser. */
import { create } from 'zustand'

export const PANEL_WIDTH = { min: 260, default: 320, max: 640 }
/** What the panel leaves of the window, at least, for the map. */
const CANVAS_MIN = 320
const KEY = 'worldmap.sidePanel'

interface PanelState {
  width: number
  collapsed: boolean
  setWidth: (width: number) => void
  setCollapsed: (collapsed: boolean) => void
}

export function clampWidth(width: number, windowWidth: number): number {
  const max = Math.max(PANEL_WIDTH.min, Math.min(PANEL_WIDTH.max, windowWidth - CANVAS_MIN))
  return Math.round(Math.max(PANEL_WIDTH.min, Math.min(max, width)))
}

/** What was stored, if it is usable: storage is user data, and may hold anything or refuse to be read. */
function load(): { width: number; collapsed: boolean } {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const { width, collapsed } = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>
    return {
      width: typeof width === 'number' && Number.isFinite(width) ? clampWidth(width, window.innerWidth) : PANEL_WIDTH.default,
      collapsed: collapsed === true,
    }
  } catch {
    return { width: PANEL_WIDTH.default, collapsed: false }
  }
}

function save({ width, collapsed }: { width: number; collapsed: boolean }): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ width, collapsed }))
  } catch {
    // storage refused (a private window, a page opened from disk): the panel just won't be remembered
  }
}

export const usePanel = create<PanelState>((set, get) => ({
  ...load(),
  setWidth: (width) => {
    set({ width: clampWidth(width, window.innerWidth) })
    save(get())
  },
  setCollapsed: (collapsed) => {
    set({ collapsed })
    save(get())
  },
}))
