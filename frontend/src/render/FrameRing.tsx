import { memo } from 'react'
import type { Circle } from '../model/linkPath'
import { useDefId } from './ids'

interface Props {
  frame: Circle
  /** The name of the element that opens the map, written along the top. */
  name: string
  color: string
  parentId: string
  openerId: string
  /** Directions of the doors on the ring (radians, clockwise from +x): the name keeps clear of them. */
  doors: readonly number[]
}

/** How far a direction is from the nearest door, in radians. */
function clearance(angle: number, doors: readonly number[]): number {
  return Math.min(Math.PI, ...doors.map((d) => Math.abs(Math.atan2(Math.sin(d - angle), Math.cos(d - angle)))))
}

/**
 * The border of the world or group whose inside this map is. A link dropped on the ring joins a world of the parent
 * map; the name leads back out to it.
 */
export const FrameRing = memo(function FrameRing({ frame, name, color, parentId, openerId, doors }: Props) {
  const arcId = useDefId()('frame-arc')
  const { center: c, radius: r } = frame
  const size = Math.max(1, r / 360)
  const fontSize = 15 * size
  // along the top, unless a door is nearer there than at the bottom; either way read left to right
  const top = clearance(-Math.PI / 2, doors) >= clearance(Math.PI / 2, doors)
  // on the bottom arc the letters stand toward the center: the baseline goes further out
  const textR = r + 10 * size + (top ? 0 : fontSize * 0.75)
  return (
    <g className="frame" data-link-map={parentId}>
      <defs>
        <path id={arcId} d={`M ${c.x - textR} ${c.y} A ${textR} ${textR} 0 0 ${top ? 1 : 0} ${c.x + textR} ${c.y}`} />
      </defs>
      <circle cx={c.x} cy={c.y} r={r} fill="none" stroke={color} strokeOpacity={0.85} strokeWidth={2.5 * size} pointerEvents="none" />
      <circle cx={c.x} cy={c.y} r={Math.max(0, r - 6 * size)} fill="none" stroke={color} strokeOpacity={0.45} strokeWidth={size} pointerEvents="none" />
      <circle className="frame-hit" cx={c.x} cy={c.y} r={r} fill="none" stroke="transparent" strokeWidth={14 * size} />
      <text className="frame-name" data-exit-map={parentId} data-exit-world={openerId} fontSize={fontSize} fontFamily="Cinzel, serif" letterSpacing={3 * size} fill={color}>
        <title>{`Back out to ${name || 'the parent map'}`}</title>
        <textPath href={`#${arcId}`} startOffset="50%" textAnchor="middle">
          {(name || 'Unnamed').toUpperCase()}
        </textPath>
      </text>
    </g>
  )
})
