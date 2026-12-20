import { memo } from 'react'
import type { MapDoc } from '../model/types'
import { isShown } from '../model/visibility'

/** "Enter" badges on worlds and groups that open a submap, at constant screen size. */
export const Affordances = memo(function Affordances({ map, zoom, ignoreZoom }: { map: MapDoc; zoom: number; ignoreZoom: boolean }) {
  const px = 1 / zoom
  const layers = new Map(map.layers.map((l) => [l.id, l]))
  const r = 9 * px
  return (
    <g className="affordances">
      {map.elements.map((e) => {
        if ((e.kind !== 'world' && e.kind !== 'group') || !e.submapId) return null
        const layer = layers.get(e.layerId)
        if (!layer?.visible || !isShown(layer, e, zoom, ignoreZoom)) return null
        // on a world, at its rim on the side away from its name (above it unless the name is above), and lifted off the
        // rim by the badge's own radius: however far out the view is zoomed, the badge never reaches the name
        const away = e.kind === 'world' && e.label.dy < 0 ? 1 : -1
        const at =
          e.kind === 'world'
            ? { x: e.center.x + e.radius * 0.72, y: e.center.y + away * (e.radius * 0.72 + r) }
            : e.label.placement.type === 'point'
              ? { x: e.label.placement.x, y: e.label.placement.y - 22 * px }
              : null
        if (!at) return null
        return (
          <g key={e.id} className="enter-badge" data-enter={e.submapId} transform={`translate(${at.x} ${at.y})`}>
            <title>{`Enter ${e.name || 'submap'}`}</title>
            <circle r={r} strokeWidth={1.5 * px} />
            <path d={`M${-4 * px} ${-2 * px}L0 ${2.5 * px}L${4 * px} ${-2 * px}`} strokeWidth={1.8 * px} fill="none" />
          </g>
        )
      })}
    </g>
  )
})
