import { memo, useMemo, type ReactNode } from 'react'
import { circleRect } from '../model/geometry'
import { arcPath, asteroidRocks, crescentShape, followsArc, motifReach, polar, spreadAngles, starShape, sunShape } from '../model/motifs'
import type { Ornament } from '../model/types'
import { FilledShape } from './FilledShape'
import { Glow } from './Glow'
import { useDefId } from './ids'
import { inPhase, useMoving } from './motion'
import { PaintDef, paintRef } from './paint'

/** The figure each motif fills: as a path, and its edge as a polygon for textures. */
function useFigure(ornament: Ornament) {
  const { center, radius, startAngle, endAngle, doubleGap, stroke, motif } = ornament
  return useMemo(() => {
    switch (motif.type) {
      case 'sun':
      case 'radiant':
        return sunShape({ center, radius, startAngle, endAngle, doubleGap, stroke }, motif)
      case 'star': {
        const star = starShape(center, radius, motif.points, motif.inner, motif.rotation)
        const d = star.outline.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + 'Z'
        return { d, outline: star.outline, shaded: star.shaded, ridges: star.ridges }
      }
      case 'moon':
        return crescentShape(center, radius, motif.phase, motif.rotation)
      case 'ring':
      case 'orbit':
      case 'asteroids':
        return null
    }
  }, [center, radius, startAngle, endAngle, doubleGap, stroke, motif])
}

/** The rocks of an asteroid belt; none for other motifs. */
function useRocks({ center, radius, startAngle, endAngle, motif }: Ornament): string[] {
  return useMemo(
    () => (motif.type === 'asteroids' ? asteroidRocks({ center, radius, startAngle, endAngle }, motif).map((rock) => rock.d) : []),
    [center, radius, startAngle, endAngle, motif],
  )
}

export const OrnamentShape = memo(function OrnamentShape({ ornament }: { ornament: Ornament }) {
  const defId = useDefId()
  const { center, radius, startAngle, endAngle, stroke, doubleGap, glow, ticks, motif } = ornament
  // it turns once it is 20 pixels across on screen
  const box = useMemo(() => (ornament.spin !== 0 ? circleRect(center, radius) : null), [ornament.spin, center, radius])
  const spin = useMoving(box, radius, 10) ? ornament.spin : 0
  const paintId = defId(`ornament-paint-${ornament.id}`)
  const fillId = defId(`ornament-fill-${ornament.id}`)
  const figure = useFigure(ornament)
  const rocks = useRocks(ornament)
  const paint = paintRef(paintId, stroke.paint)
  const arc = followsArc(motif)
  const radii = arc ? (doubleGap > 0 ? [radius - doubleGap / 2, radius + doubleGap / 2] : [radius]) : []
  const reach = radius + motifReach(ornament) + doubleGap + Math.abs(ticks?.length ?? 0) + (glow?.radius ?? 0) * 3 + stroke.width * 2
  const area = circleRect(center, reach)
  const tickAngles = arc && ticks ? spreadAngles(startAngle, endAngle, ticks.count) : []
  const tickBase = ticks && ticks.length < 0 ? radii[0]! : radii.at(-1)!
  const beads = motif.type === 'orbit' ? spreadAngles(startAngle, endAngle, motif.beads).map((angle) => polar(center, radius, angle)) : []
  const hasGlow = glow !== null && glow.radius > 0 && glow.opacity > 0
  const dash = stroke.dash?.join(' ')

  // the ring's lines and ticks, for the motifs on the arc; grown, undashed, for the glow
  const lines = (strokePaint: string, grow?: number) => (
    <>
      {radii.map((r) => (
        <path
          key={r}
          d={arcPath(center, r, startAngle, endAngle)}
          fill="none"
          stroke={strokePaint}
          strokeWidth={stroke.width + 2 * (grow ?? 0)}
          strokeDasharray={grow === undefined ? dash : undefined}
        />
      ))}
      {ticks &&
        tickAngles.map((angle) => {
          const a = polar(center, tickBase, angle)
          const b = polar(center, tickBase + ticks.length, angle)
          return (
            <line key={angle} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={strokePaint} strokeWidth={ticks.width + 2 * (grow ?? 0)} strokeLinecap="round" />
          )
        })}
    </>
  )
  const beadCircles = (beadPaint: string, grow = 0) =>
    motif.type === 'orbit' && beads.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={motif.size + grow} fill={beadPaint} />)
  // in the order they lie along the arc, so neighbours overlap one another
  const rockPaths = (rockPaint: string) =>
    rocks.map((d, i) => (
      <path
        key={i}
        d={d}
        fill={rockPaint}
        stroke={stroke.width > 0 ? paint : undefined}
        strokeWidth={stroke.width / 2}
        strokeOpacity={stroke.opacity}
        strokeLinejoin="round"
      />
    ))

  let body: ReactNode
  if (figure && 'fill' in motif) {
    const filled = (
      <FilledShape
        id={fillId}
        fill={motif.fill}
        area={area}
        outline={figure.outline}
        shape={(fillPaint, filter) => <path d={figure.d} fill={fillPaint} filter={filter} />}
      />
    )
    const edge = <path d={figure.d} fill="none" stroke={paint} strokeWidth={stroke.width} strokeDasharray={dash} strokeLinejoin="round" />
    body =
      motif.type === 'sun' || motif.type === 'radiant' ? (
        <>
          {/* under the fill, which hides the inner half and the feet of the rays: what shows is the shape's edge */}
          {stroke.width > 0 && (
            <path d={figure.d} fill="none" stroke={paint} strokeWidth={stroke.width * 2} strokeOpacity={stroke.opacity} strokeDasharray={dash} strokeLinejoin="round" />
          )}
          {filled}
          <g opacity={stroke.opacity}>{lines(paint)}</g>
        </>
      ) : (
        <>
          {filled}
          {'shaded' in figure && motif.type === 'star' && motif.shade > 0 && <path d={figure.shaded} fill="#000" opacity={motif.shade} />}
          {stroke.width > 0 && (
            <g opacity={stroke.opacity}>
              {edge}
              {'ridges' in figure && <path d={figure.ridges} fill="none" stroke={paint} strokeWidth={stroke.width * 0.6} strokeLinecap="round" />}
            </g>
          )}
        </>
      )
  } else {
    body = (
      <>
        <g opacity={stroke.opacity}>{lines(paint)}</g>
        {(motif.type === 'orbit' || motif.type === 'asteroids') && (
          <defs>
            <PaintDef id={fillId} fill={motif.fill} />
          </defs>
        )}
        {motif.type === 'orbit' && beadCircles(paintRef(fillId, motif.fill))}
        {motif.type === 'asteroids' && rockPaths(paintRef(fillId, motif.fill))}
      </>
    )
  }

  const drawn = (
    <>
      {hasGlow && (
        <Glow
          sigma={glow.radius / 2}
          opacity={glow.opacity}
          // what the glow's falloff is fitted to: a figure's broad edge, or the bead, rock or line it surrounds
          thickness={figure ? Infinity : motif.type === 'orbit' ? 2 * motif.size : motif.type === 'asteroids' ? motif.size : stroke.width}
          draw={(spread) => (
            <>
              {figure && <path d={figure.d} fill={glow.color} stroke={glow.color} strokeWidth={2 * spread} strokeLinejoin="round" />}
              {lines(glow.color, spread)}
              {beadCircles(glow.color, spread)}
              {rocks.map((d, i) => (
                <path key={i} d={d} fill={glow.color} stroke={glow.color} strokeWidth={2 * spread} strokeLinejoin="round" />
              ))}
            </>
          )}
        />
      )}
      {body}
    </>
  )

  return (
    <g data-id={ornament.id} className="el el-ornament">
      <defs>
        <PaintDef id={paintId} fill={stroke.paint} />
      </defs>
      {spin ? (
        // turns about its center, a whole turn in 360 / |spin| seconds
        <g
          className="spin"
          style={{
            transformOrigin: `${center.x}px ${center.y}px`,
            animationDuration: `${360 / Math.abs(spin)}s`,
            animationDelay: inPhase(360 / Math.abs(spin)),
            animationDirection: spin < 0 ? 'reverse' : 'normal',
          }}
        >
          {drawn}
        </g>
      ) : (
        drawn
      )}
      {arc && <path d={arcPath(center, radius, startAngle, endAngle)} className="hit" fill="none" stroke="transparent" strokeWidth={14} vectorEffect="non-scaling-stroke" />}
    </g>
  )
})
