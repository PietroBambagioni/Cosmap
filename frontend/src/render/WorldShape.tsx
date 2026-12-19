import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { resolveTextLook, resolveWorldLook, type ResolvedTextLook, type StyleContext } from '../model/styles'
import type { Group, World } from '../model/types'
import { useDefId } from './ids'
import { circlePolygon, circleRect } from '../model/geometry'
import { discGlow } from '../model/glow'
import { EmblemParts } from './EmblemShape'
import { FilledShape } from './FilledShape'
import { PaintDef, paintRef } from './paint'
import { displayText, textStyle, useFontsVersion } from './text'

interface Props {
  world: World
  group: Group | undefined
  ctx: StyleContext
}

export const WorldShape = memo(function WorldShape({ world, group, ctx }: Props) {
  const look = useMemo(() => resolveWorldLook(ctx, world, group), [ctx, world, group])
  const outline = useMemo(() => circlePolygon(world.center, world.radius), [world.center, world.radius])
  const defId = useDefId()
  const fillId = defId(`fill-${world.id}`)
  const borderId = defId(`border-${world.id}`)
  const glowId = defId(`glow-${world.id}`)
  const clipId = defId(`clip-${world.id}`)
  const { center, radius } = world
  const { glow, border } = look
  const glowDisc = useMemo(
    () => (glow.radius > 0 && glow.opacity > 0 ? discGlow(radius, glow.radius, glow.opacity) : null),
    [radius, glow.radius, glow.opacity],
  )
  return (
    <g data-id={world.id} className="el el-world">
      <defs>
        <PaintDef id={borderId} fill={border.paint} />
        {glowDisc && (
          <radialGradient id={glowId} gradientUnits="userSpaceOnUse" cx={center.x} cy={center.y} r={glowDisc.reach}>
            {glowDisc.stops.map((stop) => (
              <stop key={stop.offset} offset={stop.offset} stopColor={glow.color} stopOpacity={stop.opacity} />
            ))}
          </radialGradient>
        )}
      </defs>
      {/* a gradient, not a blur filter, which Safari runs on the CPU at a cost growing with the zoom squared */}
      {glowDisc && <circle cx={center.x} cy={center.y} r={glowDisc.reach} fill={`url(#${glowId})`} pointerEvents="none" />}
      <FilledShape
        id={fillId}
        fill={look.fill}
        area={circleRect(center, radius)}
        outline={outline}
        shape={(paint, filter) => <circle className="body" cx={center.x} cy={center.y} r={radius} fill={paint} filter={filter} />}
      />
      {world.emblem && world.emblem.parts.length > 0 && (
        <>
          <defs>
            <clipPath id={clipId}>
              <circle cx={center.x} cy={center.y} r={radius} />
            </clipPath>
          </defs>
          <g className="emblem" clipPath={`url(#${clipId})`}>
            <g transform={`translate(${center.x} ${center.y}) scale(${radius})`}>
              <EmblemParts emblem={world.emblem} tint={look.accent} />
            </g>
          </g>
        </>
      )}
      {border.width > 0 && (
        <circle
          cx={center.x}
          cy={center.y}
          r={radius}
          fill="none"
          stroke={paintRef(borderId, border.paint)}
          strokeWidth={border.width}
          strokeOpacity={border.opacity}
          strokeDasharray={border.dash?.join(' ')}
        />
      )}
      {world.label.visible && world.name && <WorldLabelView world={world} ctx={ctx} />}
    </g>
  )
})

function WorldLabelView({ world, ctx }: { world: World; ctx: StyleContext }) {
  const look = useMemo(() => resolveTextLook(ctx, world.label.textStyleId), [ctx, world.label.textStyleId])
  const x = world.center.x + world.label.dx
  const y = world.center.y + world.label.dy
  if (world.label.variant === 'banner') return <Banner x={x} y={y} text={world.name} look={look} />
  return (
    <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" style={textStyle(look)}>
      {displayText(world.name, look)}
    </text>
  )
}

/** A ribbon with notched ends behind the text, sized to the rendered text. */
function Banner({ x, y, text, look }: { x: number; y: number; text: string; look: ResolvedTextLook }) {
  const ref = useRef<SVGTextElement>(null)
  const [width, setWidth] = useState(0)
  const label = displayText(text, look)
  const fontsVersion = useFontsVersion()
  useLayoutEffect(() => {
    setWidth(ref.current?.getComputedTextLength() ?? 0)
  }, [label, look, fontsVersion])
  const h = look.fontSize * 1.6
  const pad = look.fontSize * 0.9
  const notch = h * 0.3
  const left = x - width / 2 - pad
  const right = x + width / 2 + pad
  const top = y - h / 2
  const bottom = y + h / 2
  const ribbon = `M${left - notch} ${top} H${right + notch} L${right} ${y} L${right + notch} ${bottom} H${left - notch} L${left} ${y} Z`
  return (
    <g>
      {width > 0 && (
        <path d={ribbon} fill={look.outline.color} stroke={look.color} strokeWidth={Math.max(1, look.fontSize / 14)} />
      )}
      <text
        ref={ref}
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="middle"
        style={{ ...textStyle(look), stroke: 'none' }}
      >
        {label}
      </text>
    </g>
  )
}
