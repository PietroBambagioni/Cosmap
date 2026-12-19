/**
 * A link's wobble, as roots wander: its line displaced by a smooth noise field, drawn as geometry. It stands for an
 * SVG displacement filter (feTurbulence and feDisplacementMap), which Safari runs on the CPU over the whole filter
 * region in screen pixels, at a cost that grows with the zoom squared.
 */
import { unit, perpendicular, type Sampled } from './bezier'
import { gradientNoise } from './contours'
import type { Point } from './types'

/** The scale of the noise in map units, whatever the line's width: the filter's base frequency was 0.035. */
const WAVELENGTH = 1 / 0.035
/** The most points a wobbling line is drawn with, however long it is. */
const MAX_POINTS = 2000
/** How thin and how thick the wobble may draw a line, against its own width: never down to nothing. */
const MIN_SWELL = 0.3
const MAX_SWELL = 1.8

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

export interface Wobbled extends Sampled {
  /** Per point, the share of its width the line is drawn at there. */
  swell: number[]
}

/**
 * `course` displaced across itself by a noise field over the map, in two octaves, as the filter displaced it: up to
 * about `amount * width * 1.5`. Where the field changes across the line, the line swells or thins with it, as the
 * filter's line did. It fades out towards the ends, which stay on the worlds' rims, where the markers sit.
 */
export function wobble(course: Sampled, amount: number, width: number, seed: number): Wobbled {
  const total = course.lengths.at(-1) ?? 0
  if (amount <= 0 || total <= 0 || course.points.length < 2) return { ...course, swell: course.points.map(() => 1) }
  const noise = gradientNoise(seed)
  const reach = amount * width * 1.5
  const field = (p: Point): Point => {
    const x = p.x / WAVELENGTH
    const y = p.y / WAVELENGTH
    return {
      x: reach * (noise(x, y) + noise(2 * x + 17.3, 2 * y + 5.1) / 2),
      y: reach * (noise(x + 41.7, y + 23.9) + noise(2 * x + 61.1, 2 * y + 37.3) / 2),
    }
  }
  const across = (p: Point, n: Point) => {
    const d = field(p)
    return d.x * n.x + d.y * n.y
  }
  const fade = Math.min(total / 4, WAVELENGTH)
  const envelope = (s: number) => smoothstep(s / fade) * smoothstep((total - s) / fade)

  // fine enough that the second octave's bumps are curves, not polygons
  const steps = Math.min(MAX_POINTS - 1, Math.ceil(total / (WAVELENGTH / 16)))
  const points: Point[] = []
  const swell: number[] = []
  for (let i = 0; i <= steps; i++) {
    const s = (total * i) / steps
    const { point, tangent } = along(course, s)
    const n = perpendicular(unit(tangent))
    const k = envelope(s)
    const offset = across(point, n) * k
    points.push({ x: point.x + n.x * offset, y: point.y + n.y * offset })
    // the line's edges move apart or together as the field changes across it
    const h = 0.5
    const spread = (across({ x: point.x + n.x * h, y: point.y + n.y * h }, n) - across({ x: point.x - n.x * h, y: point.y - n.y * h }, n)) / (2 * h)
    swell.push(Math.max(MIN_SWELL, Math.min(MAX_SWELL, 1 + spread * k)))
  }

  const tangents = points.map((_, i) => {
    const before = points[Math.max(0, i - 1)]!
    const after = points[Math.min(points.length - 1, i + 1)]!
    return { x: after.x - before.x, y: after.y - before.y }
  })
  // the ends leave as the course does
  tangents[0] = course.tangents[0]!
  tangents[tangents.length - 1] = course.tangents.at(-1)!
  const lengths = [0]
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y))
  return { points, tangents, lengths, swell }
}

/** The point `s` along the course, and its heading there. */
function along({ points, tangents, lengths }: Sampled, s: number): { point: Point; tangent: Point } {
  let lo = 0
  let hi = lengths.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (lengths[mid]! <= s) lo = mid
    else hi = mid
  }
  const span = lengths[hi]! - lengths[lo]!
  const t = span > 0 ? (s - lengths[lo]!) / span : 0
  const lerp = (a: Point, b: Point) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  return { point: lerp(points[lo]!, points[hi]!), tangent: lerp(unit(tangents[lo]!), unit(tangents[hi]!)) }
}
