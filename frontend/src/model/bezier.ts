import { add, length, scale, sub } from './geometry'
import type { PathNode, Point } from './types'

/** A cubic bezier segment; straight lines have c1 = a and c2 = b. */
export interface Segment {
  a: Point
  c1: Point
  c2: Point
  b: Point
}

export function segments(nodes: readonly PathNode[], closed = false): Segment[] {
  const out: Segment[] = []
  const count = closed ? nodes.length : nodes.length - 1
  for (let i = 0; i < count; i++) {
    const a = nodes[i]!
    const b = nodes[(i + 1) % nodes.length]!
    out.push({
      a: { x: a.x, y: a.y },
      c1: a.handleOut ? add(a, a.handleOut) : { x: a.x, y: a.y },
      c2: b.handleIn ? add(b, b.handleIn) : { x: b.x, y: b.y },
      b: { x: b.x, y: b.y },
    })
  }
  return out
}

export function pointAt(s: Segment, t: number): Point {
  const u = 1 - t
  const k0 = u * u * u
  const k1 = 3 * u * u * t
  const k2 = 3 * u * t * t
  const k3 = t * t * t
  return {
    x: k0 * s.a.x + k1 * s.c1.x + k2 * s.c2.x + k3 * s.b.x,
    y: k0 * s.a.y + k1 * s.c1.y + k2 * s.c2.y + k3 * s.b.y,
  }
}

/** Derivative direction at t; falls back to the chord when the control points coincide. */
export function tangentAt(s: Segment, t: number): Point {
  const u = 1 - t
  const d = {
    x: 3 * u * u * (s.c1.x - s.a.x) + 6 * u * t * (s.c2.x - s.c1.x) + 3 * t * t * (s.b.x - s.c2.x),
    y: 3 * u * u * (s.c1.y - s.a.y) + 6 * u * t * (s.c2.y - s.c1.y) + 3 * t * t * (s.b.y - s.c2.y),
  }
  return length(d) > 1e-9 ? d : sub(s.b, s.a)
}

export interface Sampled {
  points: Point[]
  tangents: Point[]
  /** Cumulative length at each point. */
  lengths: number[]
}

export function sample(segs: readonly Segment[], perSegment = 24): Sampled {
  const points: Point[] = []
  const tangents: Point[] = []
  const lengths: number[] = []
  segs.forEach((seg, i) => {
    for (let k = i === 0 ? 0 : 1; k <= perSegment; k++) {
      const t = k / perSegment
      const p = pointAt(seg, t)
      const previous = points.at(-1)
      lengths.push(previous ? lengths.at(-1)! + length(sub(p, previous)) : 0)
      points.push(p)
      tangents.push(tangentAt(seg, t))
    }
  })
  return { points, tangents, lengths }
}

export function unit(v: Point): Point {
  const len = length(v)
  return len > 1e-9 ? scale(v, 1 / len) : { x: 1, y: 0 }
}

export const perpendicular = (v: Point): Point => ({ x: -v.y, y: v.x })

/** A filled outline of a sampled path whose width goes linearly from w0 to w1, times `swell` at each point if given. */
export function taperedOutline(sampled: Sampled, w0: number, w1: number, swell?: readonly number[]): string {
  const { points, tangents, lengths } = sampled
  const total = lengths.at(-1) ?? 0
  if (points.length < 2 || total === 0) return ''
  const left: Point[] = []
  const right: Point[] = []
  points.forEach((p, i) => {
    const w = (w0 + (w1 - w0) * (lengths[i]! / total)) * (swell?.[i] ?? 1)
    const n = scale(perpendicular(unit(tangents[i]!)), w / 2)
    left.push(add(p, n))
    right.push(sub(p, n))
  })
  const fmt = (p: Point) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`
  return `M${left.map(fmt).join(' L')} L${right.reverse().map(fmt).join(' L')} Z`
}

/** Smooth handles for an anchor between `prev` and `next`. */
export function smoothHandles(prev: Point, next: Point): { handleIn: Point; handleOut: Point } {
  const t = scale(sub(next, prev), 0.25)
  return { handleIn: scale(t, -1), handleOut: t }
}

/** Closest point on a sampled path, as an index into the samples. */
export function closestSample(sampled: Sampled, p: Point): number {
  let best = 0
  let bestDistance = Infinity
  sampled.points.forEach((q, i) => {
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  })
  return best
}
