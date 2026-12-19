import { memo } from 'react'
import { linkLine, linkNodes } from '../model/linkPath'
import type { Route } from '../model/routes'
import { resolveLinkLook, type StyleContext } from '../model/styles'
import type { MapDoc, World } from '../model/types'

interface Props {
  map: MapDoc
  /** For the links' looks: a route follows a river's bends. */
  ctx: StyleContext
  zoom: number
  route: Route | null | undefined
  loreId: string | null
}

/** The route (links and numbered stops in this map) and the element whose lore is open. */
export const ExploreOverlay = memo(function ExploreOverlay({ map, ctx, zoom, route, loreId }: Props) {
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
        return [{ id: link.id, d: linkLine(linkNodes(link, source, target), link.id, resolveLinkLook(ctx, link.styleId, link.overrides)).d }]
      })
    : []
  return (
    <g className="explore-overlay" pointerEvents="none">
      {legs.map((leg) => (
        <g key={leg.id} className="route-leg">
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
      {lore && <circle className="lore-ring" cx={lore.center.x} cy={lore.center.y} r={lore.radius + 4 * px} strokeWidth={1.5 * px} strokeDasharray={`${5 * px} ${4 * px}`} fill="none" />}
    </g>
  )
})
