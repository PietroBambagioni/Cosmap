/** A river's natural course: a link's drawn course, bent into meanders. */
import type { Sampled } from './bezier'
import { gradientNoise } from './contours'
import type { Point } from './types'

/** The most points a meandering course is drawn with, however long it is. */
const MAX_POINTS = 2000
/** The sharpest a river turns from its course, in radians: just past square, so a loop curls back yet stays open. */
const MAX_TURN = 1.65
/**
 * How far towards the inside of a bend of the course the river may go, as a share of the bend's radius. Inside a
 * bend lengths along the course shrink by (1 - offset / radius): kept to at least half, meanders there stay apart.
 */
const INSIDE_REACH = 0.5
/** Gradient noise mostly stays within this, either side of 0. */
const NOISE_SPAN = 0.3

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/**
 * `course` bent into meanders. The river's heading swings to either side of the course by seeded noise, at the
 * scale of its meanders (wider the wider its bed, as a real river's); it is walked step by step, so a bend can turn back on itself as a real meander does. A pull back towards the course keeps the walk
 * in its meander belt, as a valley keeps a river, and a gentle sweep across it bends the belt itself. The walk is
 * then fitted between the course's ends, which stay where they are. `amount` (0 to 1) scales all of it, and it
 * fades out towards the ends, so the river leaves each world along the course, where the markers point.
 */
export function meander(course: Sampled, amount: number, width: number, seed: number): Sampled {
  const total = course.lengths.at(-1) ?? 0
  if (amount <= 0 || total <= 0 || course.points.length < 2) return course
  const bend = Math.max(24 * width, 90)
  const fade = Math.min(total / 3, bend)
  const envelope = (s: number) => smoothstep(s / fade) * smoothstep((total - s) / fade)
  const noise = gradientNoise(seed)
  const swing = (s: number, wavelength: number, row: number) => noise(s / wavelength, row) / NOISE_SPAN
  // `y` is how far the walk is off the course: the further, the harder it turns back
  const turn = (s: number, y: number) => {
    const t = amount * envelope(s) * 2 * swing(s, bend, 0.37) - (1.5 * y) / bend
    return Math.max(-MAX_TURN, Math.min(MAX_TURN, t))
  }
  const sweep = (s: number) => amount * envelope(s) * total * 0.04 * swing(s, total / 2, 14.97)

  // the walk, in the course's own frame: x along it, y across
  // fine enough that the tightest loop is a curve, not a polygon
  const steps = Math.min(MAX_POINTS - 1, Math.ceil(total / (bend / 48)))
  const step = total / steps
  const xs = [0]
  const ys = [0]
  for (let i = 1; i <= steps; i++) {
    const heading = turn((i - 0.5) * step, ys[i - 1]!)
    xs.push(xs[i - 1]! + Math.cos(heading) * step)
    ys.push(ys[i - 1]! + Math.sin(heading) * step)
  }
  for (let i = 0; i <= steps; i++) ys[i]! += sweep(xs[i]!)
  // fitted between the ends: stretched along the course to its length, and its drift across taken out
  const reach = Math.max(xs[steps]!, total * 0.2)
  const drift = ys[steps]!
  // about the course smoothed over half a meander, so at a corner the river swings round rather than kinks
  const { base, sides, curvature } = smoothCourse(course, steps, Math.round(bend / 2 / step))
  const walked = xs.map((x, i) => {
    const at = Math.max(0, Math.min(steps, (x * steps) / reach))
    const k = Math.min(steps - 1, Math.floor(at))
    const t = at - k
    // towards the inside of a bend of the course, eased off before the offset line could fold over itself
    const kappa = curvature[k]! + (curvature[k + 1]! - curvature[k]!) * t
    const free = ys[i]! - (drift * x) / reach
    const inward = free * kappa
    const across = inward > 0 ? free / (1 + inward / INSIDE_REACH) : free
    const lerp = (a: Point, b: Point) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    const point = lerp(base[k]!, base[k + 1]!)
    const side = lerp(sides[k]!, sides[k + 1]!)
    return { x: point.x + side.x * across, y: point.y + side.y * across }
  })

  // a light smoothing takes out the last sharp turns, where a meander is squeezed on the inside of a bend
  let points = walked
  for (let pass = 0; pass < 3; pass++) {
    const from = points
    points = from.map((p, i) =>
      i === 0 || i === from.length - 1
        ? p
        : { x: (from[i - 1]!.x + 2 * p.x + from[i + 1]!.x) / 4, y: (from[i - 1]!.y + 2 * p.y + from[i + 1]!.y) / 4 },
    )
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
  return { points, tangents, lengths }
}

/**
 * The course at `steps + 1` points evenly along it, smoothed by averaging each with up to `window` neighbours
 * either side, twice (fewer near the ends, which so stay put); at each, the unit vector across it (90° clockwise
 * from its heading) and the curvature, positive where the course bends towards that side. Averaged once, a corner
 * would round off with a curvature that jumps; twice, it changes smoothly, and so does the river's offset.
 */
function smoothCourse(course: Sampled, steps: number, window: number): { base: Point[]; sides: Point[]; curvature: number[] } {
  const total = course.lengths.at(-1)!
  const even = Array.from({ length: steps + 1 }, (_, i) => courseAt(course, (total * i) / steps))
  const average = (points: Point[]) => {
    const sx = [0]
    const sy = [0]
    points.forEach((p, i) => {
      sx.push(sx[i]! + p.x)
      sy.push(sy[i]! + p.y)
    })
    return points.map((_, i) => {
      const w = Math.min(Math.ceil(window / 2), i, steps - i)
      const n = 2 * w + 1
      return { x: (sx[i + w + 1]! - sx[i - w]!) / n, y: (sy[i + w + 1]! - sy[i - w]!) / n }
    })
  }
  const base = average(average(even))
  const sides = base.map((_, i) => {
    const a = base[Math.max(0, i - 1)]!
    const b = base[Math.min(steps, i + 1)]!
    const norm = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: -(b.y - a.y) / norm, y: (b.x - a.x) / norm }
  })
  const curvature = base.map((p, i) => {
    if (i === 0 || i === steps) return 0
    const a = base[i - 1]!
    const b = base[i + 1]!
    const ux = p.x - a.x
    const uy = p.y - a.y
    const vx = b.x - p.x
    const vy = b.y - p.y
    const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy)
    // the turn over the step, per unit of length
    return lengths > 0 ? (ux * vy - uy * vx) / lengths / ((Math.sqrt(lengths) || 1)) : 0
  })
  return { base, sides, curvature }
}

/** The point `along` the course. */
function courseAt({ points, lengths }: Sampled, along: number): Point {
  let lo = 0
  let hi = lengths.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (lengths[mid]! <= along) lo = mid
    else hi = mid
  }
  const span = lengths[hi]! - lengths[lo]!
  const t = span > 0 ? (along - lengths[lo]!) / span : 0
  const a = points[lo]!
  const b = points[hi]!
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/** Path data for a polyline. */
export function polylineData(points: readonly Point[]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('')
}
