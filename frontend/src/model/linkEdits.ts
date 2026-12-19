/** Edits of a link's bezier path. `nodes` are the link's full anchors from linkNodes(). */
import { pointAt, segments, smoothHandles, unit } from './bezier'
import { add, scale, sub } from './geometry'
import type { Circle } from './linkPath'
import type { Link, PathNode, Point } from './types'

type Path = Pick<Link, 'via' | 'sourceHandle' | 'targetHandle'>

/** Insert a smooth via node in the middle of segment `segment` (between nodes[segment] and nodes[segment+1]). */
export function insertVia(link: Path, nodes: readonly PathNode[], segment: number): number {
  const seg = segments(nodes)[segment]
  if (!seg) return -1
  const at = pointAt(seg, 0.5)
  const { handleIn, handleOut } = smoothHandles(nodes[segment]!, nodes[segment + 1]!)
  link.via.splice(segment, 0, { x: at.x, y: at.y, handleIn, handleOut })
  return segment
}

/** Toggle a via node between a sharp corner and a smooth curve. */
export function toggleSmooth(link: Path, nodes: readonly PathNode[], viaIndex: number): void {
  const node = link.via[viaIndex]
  if (!node) return
  if (node.handleIn || node.handleOut) {
    node.handleIn = null
    node.handleOut = null
  } else {
    const { handleIn, handleOut } = smoothHandles(nodes[viaIndex]!, nodes[viaIndex + 2]!)
    node.handleIn = handleIn
    node.handleOut = handleOut
  }
}

/** Add or remove the tangent handle at one end. */
export function toggleEndTangent(link: Path, nodes: readonly PathNode[], end: 'source' | 'target'): void {
  if (end === 'source') {
    link.sourceHandle = link.sourceHandle ? null : scale(sub(nodes[1]!, nodes[0]!), 1 / 3)
  } else {
    const last = nodes.at(-1)!
    link.targetHandle = link.targetHandle ? null : scale(sub(nodes.at(-2)!, last), 1 / 3)
  }
}

/** The end handle that puts the handle tip at `p`; the end point slides around the circle. */
export function endHandleTo(circle: Circle, p: Point): Point {
  const anchor = add(circle.center, scale(unit(sub(p, circle.center)), circle.radius))
  return sub(p, anchor)
}
