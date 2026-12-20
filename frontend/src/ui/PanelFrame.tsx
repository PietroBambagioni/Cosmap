import { useSyncExternalStore, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { PANEL_WIDTH, usePanel } from '../store/panel'
import { Icon } from './icons'

/** Below this width the panel is a sheet under the map (the same query is in index.css). */
export const NARROW = '(max-width: 700px)'

function useNarrow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(NARROW)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => matchMedia(NARROW).matches,
  )
}

/**
 * The side panel: resized by dragging its left edge, folded away to a narrow strip and back. In a narrow window it
 * is a sheet under the map instead, and folds down to its tabs.
 */
export function PanelFrame({ children }: { children: ReactNode }) {
  const width = usePanel((s) => s.width)
  const collapsed = usePanel((s) => s.collapsed)
  const setCollapsed = usePanel((s) => s.setCollapsed)
  const narrow = useNarrow()
  // a folded sheet still shows its tabs: picking one unfolds it
  const onClick = (e: MouseEvent) => {
    if (collapsed && e.target instanceof Element && e.target.closest('[role="tab"]')) setCollapsed(false)
  }
  // one toggle in the same place in both states, so the focus stays on it as the panel folds and unfolds
  return (
    <aside className={collapsed ? 'sidepanel collapsed' : 'sidepanel'} style={collapsed || narrow ? undefined : { width }} onClick={onClick}>
      {!collapsed && !narrow && <Splitter width={width} />}
      <button
        className="icon panel-toggle"
        aria-label={collapsed ? 'Show panel' : 'Hide panel'}
        title={collapsed ? 'Show panel' : 'Hide panel'}
        onClick={() => setCollapsed(!collapsed)}
      >
        <Icon name={collapsed ? 'panelShow' : 'panelHide'} />
      </button>
      {(!collapsed || narrow) && children}
    </aside>
  )
}

const KEY_STEP = 16

function Splitter({ width }: { width: number }) {
  const setWidth = usePanel((s) => s.setWidth)
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget
    const startX = e.clientX
    handle.setPointerCapture(e.pointerId)
    handle.classList.add('dragging')
    // the panel is on the right: dragging its edge left widens it
    const move = (ev: globalThis.PointerEvent) => setWidth(width + startX - ev.clientX)
    const end = () => {
      handle.classList.remove('dragging')
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === 'ArrowLeft' ? KEY_STEP : e.key === 'ArrowRight' ? -KEY_STEP : 0
    if (by === 0) return
    // the arrows resize here, and must not also nudge the selection on the map
    e.preventDefault()
    e.stopPropagation()
    setWidth(width + by)
  }
  return (
    <div
      className="panel-splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-valuemin={PANEL_WIDTH.min}
      aria-valuemax={PANEL_WIDTH.max}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize, double-click for the default width"
      onPointerDown={onPointerDown}
      onDoubleClick={() => setWidth(PANEL_WIDTH.default)}
      onKeyDown={onKeyDown}
    />
  )
}
