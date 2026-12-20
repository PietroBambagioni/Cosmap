import { memo, useContext, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { perpendicular, taperedOutline, unit, type Sampled } from '../model/bezier'
import { add, scale, sub, type Rect } from '../model/geometry'
import { linkLine, linkNodes, type Circle } from '../model/linkPath'
import { linkMarkers, resolveLinkLook, type ResolvedLinkLook, type StyleContext } from '../model/styles'
import type { Link, Point } from '../model/types'
import { Glow, StrokeGlow } from './Glow'
import { useDefId } from './ids'
import { flowDashes, flowInk, Motion, useMoving } from './motion'

interface Props {
  link: Link
  /** The circles the link runs between: its worlds, or where it leaves for another map. */
  source: Circle
  target: Circle
  ctx: StyleContext
}

export const LinkShape = memo(function LinkShape({ link, source, target, ctx }: Props) {
  const look = useMemo(() => resolveLinkLook(ctx, link.styleId, link.overrides), [ctx, link.styleId, link.overrides])
  const nodes = useMemo(() => linkNodes(link, source, target), [link, source, target])
  // a river bends about the course drawn, a root wobbles: the line, its glow, markers and hit area follow
  const { meander, wobble, width, endWidth } = look
  const { sampled, d, swell } = useMemo(
    () => linkLine(nodes, link.id, { meander, wobble, width, endWidth }),
    [nodes, link.id, meander, wobble, width, endWidth],
  )
  const defId = useDefId()
  const box = useMemo(() => (look.flow > 0 ? pointsBox(sampled.points) : null), [look.flow, sampled.points])
  // a flow is seen once the line is 2 pixels wide on screen; thinner, its dashes are lost and only cost frames
  const moving = useMoving(box, Math.max(look.width, look.endWidth), 2)
  const flowLayer = useContext(Motion)?.layer
  const start = sampled.points[0]
  const end = sampled.points.at(-1)
  if (!start || !end) return null

  const hasGlow = look.glow.radius > 0 && look.glow.opacity > 0
  const gradientId = defId(`link-paint-${link.id}`)
  const paint = look.color === look.endColor ? look.color : `url(#${gradientId})`
  const dash = look.dash.length > 0 ? look.dash.join(' ') : undefined
  // a filled outline where the width changes along the line: tapered, or swelling with a wobble (unless dashed)
  const outlined = look.width !== look.endWidth || (swell !== null && !dash)
  const outline = outlined ? taperedOutline(sampled, look.width, look.endWidth, swell ?? undefined) : ''
  const edge = look.outline.width > 0 ? look.outline : null

  return (
    <g data-id={link.id} className="el el-link" opacity={look.opacity}>
      <defs>
        {look.color !== look.endColor && (
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={start.x} y1={start.y} x2={end.x} y2={end.y}>
            <stop offset={0} stopColor={look.color} />
            <stop offset={1} stopColor={look.endColor} />
          </linearGradient>
        )}
      </defs>
      {/* the line widened by the glow radius, blurred by half of it: the glow shows from the line's edge out */}
      {hasGlow &&
        (outlined ? (
          <Glow
            sigma={look.glow.radius / 2}
            opacity={look.glow.opacity}
            thickness={(look.width + look.endWidth) / 2 + look.glow.radius}
            inner={look.glow.radius / 2}
            draw={(spread) => (
              <path d={outline} fill={look.glow.color} stroke={look.glow.color} strokeWidth={look.glow.radius + 2 * spread} strokeLinejoin="round" />
            )}
          />
        ) : (
          <StrokeGlow
            d={d}
            width={look.width + look.glow.radius}
            color={look.glow.color}
            sigma={look.glow.radius / 2}
            opacity={look.glow.opacity}
            inner={look.glow.radius / 2}
          />
        ))}
      {edge &&
        (outlined ? (
          <path d={outline} fill="none" stroke={edge.color} strokeWidth={2 * edge.width} strokeLinejoin="round" />
        ) : (
          <path
            d={d}
            fill="none"
            stroke={edge.color}
            strokeWidth={look.width + 2 * edge.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dash}
          />
        ))}
      {outlined ? (
        <path d={outline} fill={paint} />
      ) : (
        <path d={d} fill="none" stroke={paint} strokeWidth={look.width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
      )}
      {moving && flowLayer && createPortal(<FlowLine d={d} look={look} />, flowLayer)}
      <Markers sampled={sampled} look={look} direction={link.direction} />
      <path d={d} className="hit" fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" />
    </g>
  )
})

function pointsBox(points: readonly Point[]): Rect {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Dashes running along the line from its source to its target, as fast as it flows, drawn in the layer over the map. */
function FlowLine({ d, look }: { d: string; look: ResolvedLinkLook }) {
  // as wide as the line's narrower end, so they never spill over a tapered line
  const width = Math.min(look.width, look.endWidth)
  const { dasharray, style } = flowDashes(width, look.flow)
  const ink = flowInk(look.color)
  return (
    <path
      d={d}
      className="flow"
      fill="none"
      stroke={ink.color}
      strokeOpacity={ink.opacity}
      strokeWidth={width * 0.6}
      strokeLinecap="round"
      strokeDasharray={dasharray}
      style={style}
    />
  )
}

function Markers({ sampled, look, direction }: { sampled: Sampled; look: ResolvedLinkLook; direction: Link['direction'] }) {
  const { points, tangents } = sampled
  const first = points[0]!
  const last = points.at(-1)!
  const markers = linkMarkers(look, direction)
  const colorAt = (lineColor: string) => (look.markerColor === 'line' ? lineColor : look.markerColor)
  const edge = look.outline.width > 0 ? look.outline : null
  return (
    <>
      <Marker kind={markers.start} tip={first} dir={scale(unit(tangents[0]!), -1)} width={look.width} color={colorAt(look.color)} edge={edge} />
      <Marker kind={markers.end} tip={last} dir={unit(tangents.at(-1)!)} width={look.endWidth} color={colorAt(look.endColor)} edge={edge} />
    </>
  )
}

interface MarkerProps {
  kind: ResolvedLinkLook['startMarker']
  tip: Point
  dir: Point
  width: number
  color: string
  edge: ResolvedLinkLook['outline'] | null
}

/** A marker whose tip touches the world, pointing along `dir`. */
function Marker({ kind, tip, dir, width, color, edge }: MarkerProps) {
  const size = Math.max(5, width * 3)
  const n = perpendicular(dir)
  const back = (k: number) => sub(tip, scale(dir, size * k))
  const fmt = (p: Point) => `${p.x} ${p.y}`
  // the outline is stroked under the fill, so its full width shows outside the shape
  const paint = edge ? { fill: color, stroke: edge.color, strokeWidth: 2 * edge.width, strokeLinejoin: 'round' as const, paintOrder: 'stroke' } : { fill: color }
  switch (kind) {
    case 'none':
      return null
    case 'arrow': {
      const base = back(1)
      const left = add(base, scale(n, size * 0.55))
      const right = sub(base, scale(n, size * 0.55))
      return <path d={`M${fmt(tip)} L${fmt(left)} L${fmt(right)} Z`} {...paint} />
    }
    case 'diamond': {
      const mid = back(0.6)
      const tail = back(1.2)
      const left = add(mid, scale(n, size * 0.4))
      const right = sub(mid, scale(n, size * 0.4))
      return <path d={`M${fmt(tip)} L${fmt(left)} L${fmt(tail)} L${fmt(right)} Z`} {...paint} />
    }
    case 'dot': {
      const center = back(0.4)
      return <circle cx={center.x} cy={center.y} r={size * 0.4} {...paint} />
    }
    case 'star':
      return <path d={starPath(tip, dir, size)} {...paint} />
  }
}

/**
 * A four-pointed star with concave sides, upright whatever the link's direction,
 * `halfHeight` tall above and below its center. Its nearest point touches the world at `tip`.
 */
function starPath(tip: Point, dir: Point, halfHeight: number): string {
  const h = halfHeight
  const w = h * 0.68
  // the farthest the star reaches along `dir` from its center, so it sits just outside the world
  const reach = Math.max(Math.abs(dir.x) * w, Math.abs(dir.y) * h)
  const { x, y } = sub(tip, scale(dir, reach))
  const k = 0.25 // how far in the sides curve, toward the center
  return (
    `M${x} ${y - h}` +
    `Q${x + w * k} ${y - h * k} ${x + w} ${y}` +
    `Q${x + w * k} ${y + h * k} ${x} ${y + h}` +
    `Q${x - w * k} ${y + h * k} ${x - w} ${y}` +
    `Q${x - w * k} ${y - h * k} ${x} ${y - h}Z`
  )
}
