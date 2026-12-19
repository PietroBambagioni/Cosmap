import { memo, useMemo } from 'react'
import { unit } from '../model/bezier'
import type { Exit } from '../model/exits'
import type { Crossing } from '../model/frame'
import { distance, scale } from '../model/geometry'
import type { Circle } from '../model/linkPath'
import { resolveLinkLook, type StyleContext } from '../model/styles'
import type { Point } from '../model/types'
import { LinkShape } from './LinkShape'

/** How far into the frame a line arriving at a door bends, at most. */
const DOOR_PULL = 160

/**
 * A link to a world of another map, as this map shows it: from the local world into the element that opens the way
 * down, or out to a door on the frame, labelled with where it leads. The far end has no bends of its own: the link's
 * via nodes and its far handle belong to the other map's view.
 */
export const CrossLink = memo(function CrossLink({ exit, crossing, ctx }: { exit: Exit; crossing: Crossing; ctx: StyleContext }) {
  const { link, local } = exit
  const localIsSource = link.source.worldId === local.id
  const drawn = useMemo(() => {
    const far: Circle = crossing.kind === 'inward' ? crossing.circle : { center: crossing.at, radius: 0 }
    // a line reaches a door square to the frame, from inside
    const farHandle = crossing.kind === 'door' ? scale(crossing.normal, -Math.min(DOOR_PULL, 0.35 * distance(crossing.at, local.center))) : null
    const handle = localIsSource ? link.sourceHandle : link.targetHandle
    return {
      link: { ...link, via: [], sourceHandle: localIsSource ? handle : farHandle, targetHandle: localIsSource ? farHandle : handle },
      source: localIsSource ? local : far,
      target: localIsSource ? far : local,
    }
  }, [link, local, crossing, localIsSource])
  const color = useMemo(() => resolveLinkLook(ctx, link.styleId, link.overrides).color, [ctx, link.styleId, link.overrides])
  return (
    <g className="el-exit">
      <LinkShape link={drawn.link} source={drawn.source} target={drawn.target} ctx={ctx} />
      {crossing.kind === 'door' && (
        <Door
          at={crossing.at}
          normal={crossing.normal}
          size={Math.max(1, crossing.frame.radius / 360)}
          color={color}
          name={exit.otherName}
          linkId={link.id}
          end={localIsSource ? 'source' : 'target'}
          mapId={exit.otherMapId}
          worldId={exit.otherWorldId}
        />
      )}
    </g>
  )
})

interface DoorProps {
  at: Point
  normal: Point
  /** Scale of the door and its label: larger on larger frames. */
  size: number
  color: string
  name: string
  linkId: string
  end: 'source' | 'target'
  mapId: string
  worldId: string
}

/** Where a link leaves through the frame: a mark on it, and outside, a badge that leads to the other end. */
function Door({ at, normal, size, color, name, linkId, end, mapId, worldId }: DoorProps) {
  const label = `⇢ ${name || 'Unnamed world'}`
  const w = (label.length * 6.4 + 14) * size
  const h = 18 * size
  // the badge stands off the frame along the normal, however it is turned
  const off = 8 * size + Math.abs(normal.x) * (w / 2) + Math.abs(normal.y) * (h / 2)
  const c = { x: at.x + normal.x * off, y: at.y + normal.y * off }
  const n = unit(normal)
  return (
    <g className="door exit-badge" data-door={linkId} data-end={end} data-exit-map={mapId} data-exit-world={worldId}>
      <title>{`Go to ${name || 'the linked world'}`}</title>
      <line x1={at.x} y1={at.y} x2={at.x + n.x * 8 * size} y2={at.y + n.y * 8 * size} stroke={color} strokeWidth={1.5 * size} />
      <circle cx={at.x} cy={at.y} r={5 * size} fill="#10181a" stroke={color} strokeWidth={1.5 * size} />
      <rect x={c.x - w / 2} y={c.y - h / 2} width={w} height={h} rx={h / 2} fill="#10181a" stroke={color} strokeWidth={size} />
      <text x={c.x} y={c.y + 0.5 * size} textAnchor="middle" dominantBaseline="middle" fontSize={10.5 * size} fontFamily="Cinzel, serif" fill="#ece3cb">
        {label}
      </text>
    </g>
  )
}
