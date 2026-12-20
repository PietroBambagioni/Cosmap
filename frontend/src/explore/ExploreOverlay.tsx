import { memo } from 'react'
import { linkLine, linkNodes } from '../model/linkPath'
import { formatQuantity, type Route } from '../model/routes'
import { resolveLinkLook, type StyleContext } from '../model/styles'
import type { MapDoc, World } from '../model/types'
import type { ReachResult } from './useRouteResult'

interface Props {
  map: MapDoc
  /** For the links' looks: a route follows a river's bends. */
  ctx: StyleContext
  zoom: number
  route: Route | null | undefined
  reach: ReachResult | undefined
  /** Worlds the route keeps away from. */
  avoid: readonly string[]
  loreId: string | null
}

/**
 * The route (links and numbered stops in this map) or the reach (the start, and each world within it with what it
 * costs to get there), the worlds kept away from, and the element whose lore is open.
 */
export const ExploreOverlay = memo(function ExploreOverlay({ map, ctx, zoom, route, reach, avoid, loreId }: Props) {
  const px = 1 / zoom
  const worlds = new Map(map.elements.filter((e): e is World => e.kind === 'world').map((w) => [w.id, w]))
  const lore = loreId ? worlds.get(loreId) : undefined
  const legs = route
    ? route.steps.slice(1).flatMap((step, i) => {
        const from = worlds.get(route.steps[i]!.worldId)
        const to = worlds.get(step.worldId)
        const link = map.elements.find((e) => e.id === step.linkId)
        if (!from || !to || link?.kind !== 'link') return []
        // the link may run against the route's direction
        const [source, target] = link.source.worldId === from.id ? [from, to] : [to, from]
        return [{ key: `${link.id}-${i}`, d: linkLine(linkNodes(link, source, target), link.id, resolveLinkLook(ctx, link.styleId, link.overrides)).d }]
      })
    : []
  return (
    <g className="explore-overlay" pointerEvents="none">
      {legs.map((leg) => (
        <g key={leg.key} className="route-leg">
          <path d={leg.d} strokeWidth={10 * px} className="route-glow" />
          <path d={leg.d} strokeWidth={3 * px} className="route-line" />
        </g>
      ))}
      {route?.steps.map((step, i) => {
        const w = worlds.get(step.worldId)
        if (!w) return null
        const r = w.radius + 6 * px
        return (
          <g key={`${step.worldId}-${i}`} className={i === 0 ? 'route-stop start' : i === route.steps.length - 1 ? 'route-stop end' : 'route-stop'}>
            <circle cx={w.center.x} cy={w.center.y} r={r} strokeWidth={2.5 * px} fill="none" />
            <circle cx={w.center.x - r * 0.7} cy={w.center.y - r * 0.7} r={9 * px} className="route-number" />
            <text x={w.center.x - r * 0.7} y={w.center.y - r * 0.7} fontSize={11 * px} textAnchor="middle" dominantBaseline="central">
              {i + 1}
            </text>
          </g>
        )
      })}
      {reach && <ReachMarks reach={reach} worlds={worlds} px={px} />}
      {avoid.map((id) => {
        const w = worlds.get(id)
        if (!w) return null
        const r = w.radius + 6 * px
        const d = r * Math.SQRT1_2
        return (
          <g key={id} className="avoid-mark" strokeWidth={2 * px}>
            <circle cx={w.center.x} cy={w.center.y} r={r} fill="none" strokeDasharray={`${6 * px} ${4 * px}`} />
            <line x1={w.center.x - d} y1={w.center.y - d} x2={w.center.x + d} y2={w.center.y + d} />
          </g>
        )
      })}
      {lore && <circle className="lore-ring" cx={lore.center.x} cy={lore.center.y} r={lore.radius + 4 * px} strokeWidth={1.5 * px} strokeDasharray={`${5 * px} ${4 * px}`} fill="none" />}
    </g>
  )
})

function ReachMarks({ reach, worlds, px }: { reach: ReachResult; worlds: ReadonlyMap<string, World>; px: number }) {
  const start = worlds.get(reach.startId)
  return (
    <>
      {start && (
        <g className="route-stop start">
          <circle cx={start.center.x} cy={start.center.y} r={start.radius + 6 * px} strokeWidth={2.5 * px} fill="none" />
        </g>
      )}
      {reach.reached.map((r) => {
        const w = worlds.get(r.worldId)
        if (!w) return null
        const ring = w.radius + 6 * px
        return (
          <g key={r.worldId} className="reach-stop" data-reached={r.worldId}>
            <circle cx={w.center.x} cy={w.center.y} r={ring} strokeWidth={2 * px} fill="none" />
            <text x={w.center.x} y={w.center.y - ring - 4 * px} fontSize={11 * px} strokeWidth={3 * px} textAnchor="middle">
              {formatQuantity(r.total, reach.metric.unit)}
            </text>
          </g>
        )
      })}
    </>
  )
}
