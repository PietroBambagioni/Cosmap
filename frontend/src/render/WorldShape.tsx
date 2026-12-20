import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { resolveTextLook, resolveWorldLook, type ResolvedTextLook, type StyleContext } from '../model/styles'
import type { Group, World } from '../model/types'
import { useDefId } from './ids'
import { inPhase, useMoving } from './motion'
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
  /** Whether its label is too small on screen to read: the canvas then hides it (see index.css). */
  smallLabel?: boolean
}

export const WorldShape = memo(function WorldShape({ world, group, ctx, smallLabel = false }: Props) {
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
  // the glow breathes, `pulse` seconds a breath, once the world is 20 pixels across on screen
  const glowBox = useMemo(() => (glowDisc && look.pulse > 0 ? circleRect(center, glowDisc.reach) : null), [glowDisc, look.pulse, center])
  const pulse = useMoving(glowBox, radius, 10) ? look.pulse : 0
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
      {glowDisc && (
        <circle
          cx={center.x}
          cy={center.y}
          r={glowDisc.reach}
          fill={`url(#${glowId})`}
          pointerEvents="none"
          className={pulse ? 'pulse' : undefined}
          style={pulse ? { animationDuration: `${pulse}s`, animationDelay: inPhase(pulse) } : undefined}
        />
      )}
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
      {world.label.visible && world.name && <WorldLabel world={world} ctx={ctx} small={smallLabel} />}
    </g>
  )
})

/** A world's name, plain or on a banner; `small` marks it as too small on screen to read. */
export function WorldLabel({ world, ctx, small }: { world: World; ctx: StyleContext; small: boolean }) {
  const look = useMemo(() => resolveTextLook(ctx, world.label.textStyleId), [ctx, world.label.textStyleId])
  const x = world.center.x + world.label.dx
  const y = world.center.y + world.label.dy
  const className = small ? 'label-small' : undefined
  if (world.label.variant === 'banner') return <Banner x={x} y={y} text={world.name} look={look} className={className} />
  return (
    <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" style={textStyle(look)} className={className}>
      {displayText(world.name, look)}
    </text>
  )
}

/** A ribbon with notched ends behind the text, sized to the rendered text. */
function Banner({ x, y, text, look, className }: { x: number; y: number; text: string; look: ResolvedTextLook; className: string | undefined }) {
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
    <g className={className}>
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
