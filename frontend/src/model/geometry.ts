import type { PathNode, Point } from './types'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k })
export const length = (a: Point): number => Math.hypot(a.x, a.y)
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

export function rectFromPoints(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const r of rects) {
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    maxX = Math.max(maxX, r.x + r.w)
    maxY = Math.max(maxY, r.y + r.h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

export function circleRect(center: Point, radius: number): Rect {
  return { x: center.x - radius, y: center.y - radius, w: radius * 2, h: radius * 2 }
}

export function pointsRect(points: readonly Point[]): Rect | null {
  return unionRects(points.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })))
}

export function inflateRect(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by }
}

/** A circle as a polygon, for the textures that follow a shape's edge. */
export function circlePolygon(center: Point, radius: number, sides = 72): Point[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2
    return { x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a) }
  })
}

export function rectPolygon(r: Rect): Point[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ]
}

/** SVG path data for a sequence of bezier anchors, open or closed. */
export function pathData(nodes: readonly PathNode[], closed: boolean): string {
  const first = nodes[0]
  if (!first) return ''
  const parts = [`M${first.x} ${first.y}`]
  const count = closed ? nodes.length : nodes.length - 1
  for (let i = 0; i < count; i++) {
    const a = nodes[i]!
    const b = nodes[(i + 1) % nodes.length]!
    parts.push(segment(a, b))
  }
  if (closed) parts.push('Z')
  return parts.join(' ')
}

function segment(a: PathNode, b: PathNode): string {
  if (!a.handleOut && !b.handleIn) return `L${b.x} ${b.y}`
  const c1 = a.handleOut ? add(a, a.handleOut) : a
  const c2 = b.handleIn ? add(b, b.handleIn) : b
  return `C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`
}
