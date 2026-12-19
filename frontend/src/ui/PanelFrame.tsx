import { type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { PANEL_WIDTH, usePanel } from '../store/panel'
import { Icon } from './icons'

/** The side panel: resized by dragging its left edge, folded away to a narrow strip and back. */
export function PanelFrame({ children }: { children: ReactNode }) {
  const width = usePanel((s) => s.width)
  const collapsed = usePanel((s) => s.collapsed)
  const setCollapsed = usePanel((s) => s.setCollapsed)
  if (collapsed) {
    return (
      <aside className="sidepanel collapsed">
        <button className="icon" aria-label="Show panel" title="Show panel" onClick={() => setCollapsed(false)}>
          <Icon name="panelShow" />
        </button>
      </aside>
    )
  }
  return (
    <aside className="sidepanel" style={{ width }}>
      <Splitter width={width} />
      <button className="icon panel-hide" aria-label="Hide panel" title="Hide panel" onClick={() => setCollapsed(true)}>
        <Icon name="panelHide" />
      </button>
      {children}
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
