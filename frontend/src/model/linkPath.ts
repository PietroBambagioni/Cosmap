import { add, pathData, scale, sub } from './geometry'
import { sample, segments, unit, type Sampled } from './bezier'
import { meander, polylineData } from './meander'
import type { ResolvedLinkLook } from './styles'
import { wobble } from './wobble'
import type { Link, PathNode, Point } from './types'

export interface Circle {
  center: Point
  radius: number
}

/**
 * The bezier anchors of a link: its ends sit on the world circles, pointing
 * at the first control point (the end handle, the nearest via node, or the
 * other world), so they follow the worlds when those move.
 */
export function linkNodes(link: Pick<Link, 'via' | 'sourceHandle' | 'targetHandle'>, source: Circle, target: Circle): PathNode[] {
  const firstToward = link.via[0] ?? target.center
  const lastToward = link.via.at(-1) ?? source.center
  const dirStart = link.sourceHandle ?? sub(firstToward, source.center)
  const dirEnd = link.targetHandle ?? sub(lastToward, target.center)
  const start = add(source.center, scale(unit(dirStart), source.radius))
  const end = add(target.center, scale(unit(dirEnd), target.radius))
  return [
    { ...start, handleIn: null, handleOut: link.sourceHandle },
    ...link.via,
    { ...end, handleIn: link.targetHandle, handleOut: null },
  ]
}

/** A stable small integer from an id, used as a noise seed. */
export function seedOf(id: string): number {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 9973
  return h
}

/**
 * The line a link is drawn along, sampled and as path data: the course through its `nodes`, bent into meanders
 * and wobbled when its look asks for them. Seeded by the link's `id`, so each river keeps its own bends. With a
 * wobble, `swell` is the share of its width the line is drawn at, at each point; null without.
 */
export function linkLine(
  nodes: readonly PathNode[],
  id: string,
  look: Pick<ResolvedLinkLook, 'meander' | 'wobble' | 'width' | 'endWidth'>,
): { sampled: Sampled; d: string; swell: number[] | null } {
  const course = sample(segments(nodes))
  const width = Math.max(look.width, look.endWidth)
  const bent = look.meander > 0 ? meander(course, look.meander, width, seedOf(id)) : null
  if (look.wobble > 0) {
    const { swell, ...sampled } = wobble(bent ?? course, look.wobble, width, seedOf(id))
    return { sampled, d: polylineData(sampled.points), swell }
  }
  if (bent) return { sampled: bent, d: polylineData(bent.points), swell: null }
  return { sampled: course, d: pathData(nodes, false), swell: null }
}
