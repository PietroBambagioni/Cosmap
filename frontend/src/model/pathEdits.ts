/** Edits of a free bezier path (regions, text paths). */
import { pointAt, segments, smoothHandles } from './bezier'
import type { PathNode } from './types'

const neighbours = (nodes: readonly PathNode[], i: number, closed: boolean) => {
  const n = nodes.length
  const prev = nodes[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]!
  const next = nodes[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!
  return { prev, next }
}

/** Insert a smooth node in the middle of `segment`; returns its index. */
export function insertNode(nodes: PathNode[], closed: boolean, segment: number): number {
  const seg = segments(nodes, closed)[segment]
  if (!seg) return -1
  const at = pointAt(seg, 0.5)
  const a = nodes[segment]!
  const b = nodes[(segment + 1) % nodes.length]!
  nodes.splice(segment + 1, 0, { x: at.x, y: at.y, ...smoothHandles(a, b) })
  return segment + 1
}

export function toggleSmoothNode(nodes: PathNode[], closed: boolean, i: number): void {
  const node = nodes[i]
  if (!node) return
  if (node.handleIn || node.handleOut) {
    node.handleIn = null
    node.handleOut = null
    return
  }
  const { prev, next } = neighbours(nodes, i, closed)
  const { handleIn, handleOut } = smoothHandles(prev, next)
  node.handleIn = handleIn
  node.handleOut = handleOut
}

/** Remove a node unless the path would drop below `min` nodes. */
export function removeNode(nodes: PathNode[], i: number, min: number): boolean {
  if (nodes.length <= min || i < 0 || i >= nodes.length) return false
  nodes.splice(i, 1)
  return true
}

/** The same path walked backwards. */
export function reversed(nodes: readonly PathNode[]): PathNode[] {
  return [...nodes].reverse().map((n) => ({ ...n, handleIn: n.handleOut, handleOut: n.handleIn }))
}
