/** Geometry of the ornament motifs: arcs, the sun's rays, the star's points, the moon's crescent. */
import { mulberry32 } from './contours'
import { circlePolygon } from './geometry'
import type { Fill, Ornament, Point } from './types'

export type Motif = Ornament['motif']
export type MotifType = Motif['type']
export type SunMotif = Extract<Motif, { type: 'sun' }>
export type RadiantMotif = Extract<Motif, { type: 'radiant' }>
export type SunStyle = SunMotif['style']
export type AsteroidsMotif = Extract<Motif, { type: 'asteroids' }>

const DEG = Math.PI / 180
const fmt = (n: number) => (Math.round(n * 100) / 100).toString()

/** A point at `angle` degrees clockwise from 12 o'clock. */
export function polar(center: Point, radius: number, angle: number): Point {
  const a = angle * DEG
  return { x: center.x + radius * Math.sin(a), y: center.y - radius * Math.cos(a) }
}

/** The arc of the circle about `center` from `start` to `end` degrees, clockwise; a whole circle from 360 on. */
export function arcPath(center: Point, radius: number, start: number, end: number): string {
  if (end - start >= 360) {
    // two half circles: an arc command cannot draw a full circle
    const top = polar(center, radius, 0)
    const bottom = polar(center, radius, 180)
    return `M${top.x} ${top.y} A${radius} ${radius} 0 1 1 ${bottom.x} ${bottom.y} A${radius} ${radius} 0 1 1 ${top.x} ${top.y}`
  }
  const a = polar(center, radius, start)
  const b = polar(center, radius, end)
  const large = end - start > 180 ? 1 : 0
  return `M${a.x} ${a.y} A${radius} ${radius} 0 ${large} 1 ${b.x} ${b.y}`
}

function polygonPath(points: readonly Point[]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${fmt(p.x)} ${fmt(p.y)}`).join('') + 'Z'
}

/** `count` angles spread over the arc: from its start on a whole circle, each in the middle of its share on a part. */
export function spreadAngles(start: number, end: number, count: number): number[] {
  const span = end - start
  return Array.from({ length: count }, (_, i) => start + (span * (i + (span >= 360 ? 0 : 0.5))) / count)
}

/** Whether a motif follows the arc and takes the double line and ticks; star and moon are whole figures. */
export function followsArc(motif: Motif): boolean {
  return motif.type !== 'star' && motif.type !== 'moon'
}

/** The outer edge of the ornament's lines, where the sun's rays leave the disc. */
function ringEdge({ radius, doubleGap, stroke }: Pick<Ornament, 'radius' | 'doubleGap' | 'stroke'>): number {
  return radius + doubleGap / 2 + stroke.width / 2
}

/** How far past its radius the motif reaches. */
export function motifReach(ornament: Ornament): number {
  const { motif, radius } = ornament
  switch (motif.type) {
    case 'sun':
    case 'radiant':
      return ringEdge(ornament) - radius + motif.length
    case 'orbit':
      return motif.size
    case 'asteroids':
      return motif.size + motif.spread
    case 'ring':
    case 'star':
    case 'moon':
      return 0
  }
}

/**
 * The sun: its disc (a sector on a part of a circle) and rays, as one path whose parts all wind clockwise, so they
 * fill as one shape; and the disc's edge as a polygon, for textures. A radiant ring is the rays alone.
 */
export function sunShape(
  ornament: Pick<Ornament, 'center' | 'radius' | 'startAngle' | 'endAngle' | 'doubleGap' | 'stroke'>,
  motif: SunMotif | RadiantMotif,
): { d: string; outline: Point[] } {
  const { center, radius, startAngle, endAngle } = ornament
  const whole = endAngle - startAngle >= 360
  const edge = ringEdge(ornament)
  const sun = motif.type === 'sun'
  const disc = !sun ? '' : whole
    ? `${arcPath(center, radius, 0, 360)}Z`
    : `M${center.x} ${center.y}L${arcPath(center, radius, startAngle, endAngle).slice(1)}Z`
  const outline = !sun
    ? circlePolygon(center, edge + motif.length)
    : whole
      ? circlePolygon(center, radius)
      : [center, ...Array.from({ length: 49 }, (_, i) => polar(center, radius, startAngle + ((endAngle - startAngle) * i) / 48))]
  // the sun's rays start inside its disc, which hides their feet; a ring's on its outer line's edge, so the edge
  // drawn under them stays under that line
  const inner = sun ? radius * 0.7 : edge
  const pitch = Math.min(endAngle - startAngle, 360) / motif.rays
  const halfPitch = (edge * pitch * DEG) / 2
  const rays = spreadAngles(startAngle, endAngle, motif.rays).map((angle, i) => {
    const flame = motif.style === 'flame' || (motif.style === 'mixed' && i % 2 === 1)
    const short = motif.style === 'straight' && i % 2 === 1
    const length = motif.length * (short ? 0.55 : flame && motif.style === 'mixed' ? 0.9 : 1)
    const width = Math.min(halfPitch * (flame ? 0.62 : short ? 0.55 : 0.7), length * 0.3)
    // u out from the center, v across clockwise, as arc length: the feet sit on the circles
    const at = (u: number, v: number) => polar(center, u, angle + (v / u) / DEG)
    const foot = (side: number) => at(inner, (side * width * inner) / edge)
    if (!flame) return polygonPath([foot(-1), at(edge, -width), at(edge + length, 0), at(edge, width), foot(1)])
    const amplitude = length * 0.08
    const side = (sign: number) =>
      Array.from({ length: 15 }, (_, k) => {
        const t = k / 14
        return at(edge + t * length, amplitude * Math.sin(3 * Math.PI * t) + sign * width * (1 - t) ** 0.75)
      })
    return polygonPath([foot(-1), ...side(-1), ...side(1).reverse().slice(1), foot(1)])
  })
  return { d: disc + rays.join(''), outline }
}

/** The star: its outline, the shaded side of each point, and the ridge lines from the center to the tips. */
export function starShape(center: Point, radius: number, points: number, inner: number, rotation: number) {
  const half = 180 / points
  const tips = Array.from({ length: points }, (_, i) => rotation + (360 * i) / points)
  const outline = tips.flatMap((angle) => [polar(center, radius, angle), polar(center, radius * inner, angle + half)])
  const shaded = tips.map((angle) => polygonPath([center, polar(center, radius, angle), polar(center, radius * inner, angle + half)])).join('')
  const ridges = tips.map((angle) => polygonPath([center, polar(center, radius, angle)]).slice(0, -1)).join('')
  return { outline, shaded, ridges }
}

/**
 * The crescent: the disc less a disc of the same size moved `2 * radius * phase` away from the side that faces
 * `rotation`. As a path with arcs, and as a polygon for textures.
 */
export function crescentShape(center: Point, radius: number, phase: number, rotation: number): { d: string; outline: Point[] } {
  if (phase >= 1) return { d: `${arcPath(center, radius, 0, 360)}Z`, outline: circlePolygon(center, radius) }
  const shift = 2 * radius * phase
  // the horns, where the circles cross, seen from the center at `spread` either side of the dark side
  const spread = Math.acos(shift / (2 * radius)) / DEG
  const dark = rotation + 180
  const shadow = polar(center, shift, dark)
  const a = polar(center, radius, dark + spread)
  const b = polar(center, radius, dark - spread)
  const r = fmt(radius)
  const d = `M${fmt(a.x)} ${fmt(a.y)}A${r} ${r} 0 1 1 ${fmt(b.x)} ${fmt(b.y)}A${r} ${r} 0 0 0 ${fmt(a.x)} ${fmt(a.y)}Z`
  const lit = Array.from({ length: 49 }, (_, i) => polar(center, radius, dark + spread + ((360 - 2 * spread) * i) / 48))
  const inside = Array.from({ length: 23 }, (_, i) => polar(shadow, radius, rotation + spread - (2 * spread * (i + 1)) / 24))
  return { d, outline: [...lit, ...inside] }
}

/**
 * The rocks of an asteroid belt: each a closed path about its center, at most `size` across from it. Gaps between them are drawn at random, so they bunch up and
 * overlap in places and leave stretches empty in others; sizes favour small rocks, and each strays off the ring
 * by up to `spread`. The same seed gives the same belt.
 */
export function asteroidRocks(
  ornament: Pick<Ornament, 'center' | 'radius' | 'startAngle' | 'endAngle'>,
  motif: AsteroidsMotif,
): { d: string; center: Point; size: number }[] {
  const { center, radius, startAngle, endAngle } = ornament
  const random = mulberry32(motif.seed)
  const whole = endAngle - startAngle >= 360
  const span = Math.min(endAngle - startAngle, 360)
  // exponential gaps, as between events at random; on a part of a circle one more gap closes it at the end
  const gaps = Array.from({ length: motif.rocks + (whole ? 0 : 1) }, () => -Math.log(1 - random()))
  const sum = gaps.reduce((a, b) => a + b, 0)
  const turn = whole ? random() * 360 : 0
  let along = 0
  return Array.from({ length: motif.rocks }, (_, i) => {
    along += gaps[i]!
    const size = motif.size * (0.3 + 0.7 * random() ** 2)
    // a sum of two uniforms: most rocks keep near the ring
    const off = motif.spread * (random() + random() - 1)
    const at = polar(center, radius + off, startAngle + turn + (span * along) / sum)
    return { d: rockPath(at, size, random), center: at, size }
  })
}

/** A lumpy rounded rock of about `size` radius: a smooth curve through the midpoints of a jagged polygon. */
function rockPath(at: Point, size: number, random: () => number): string {
  const corners = 7 + Math.floor(random() * 4)
  const turn = random() * 360
  const vertices = Array.from({ length: corners }, (_, j) =>
    polar(at, size * (0.7 + 0.3 * random()), turn + (360 * (j + (random() - 0.5) * 0.6)) / corners),
  )
  const mid = (a: Point, b: Point) => `${fmt((a.x + b.x) / 2)} ${fmt((a.y + b.y) / 2)}`
  const last = vertices.at(-1)!
  return (
    `M${mid(last, vertices[0]!)}` +
    vertices.map((v, j) => `Q${fmt(v.x)} ${fmt(v.y)} ${mid(v, vertices[(j + 1) % corners]!)}`).join('') +
    'Z'
  )
}

const GOLD: Fill = { type: 'solid', color: '#f2c45a' }
// rock lit from the upper left
const ROCK: Fill = {
  type: 'radial',
  cx: 0.35,
  cy: 0.3,
  stops: [
    { offset: 0, color: '#cdbfa8' },
    { offset: 0.5, color: '#7e6c58' },
    { offset: 1, color: '#2b221a' },
  ],
}
const MOONLIGHT: Fill = { type: 'solid', color: '#ece3c6' }
// a sphere lit from the upper left
const PEARL: Fill = {
  type: 'radial',
  cx: 0.35,
  cy: 0.3,
  stops: [
    { offset: 0, color: '#fdf1c6' },
    { offset: 0.45, color: '#e0b252' },
    { offset: 1, color: '#6e4a14' },
  ],
}

/**
 * `motif` turned into a motif of `type`, sized for an ornament of `radius`; its fill carries over when it has one,
 * and between sun and radiant ring the rays do too.
 */
export function convertMotif(motif: Motif, type: MotifType, radius: number): Motif {
  if (type === motif.type) return motif
  if ((type === 'sun' || type === 'radiant') && (motif.type === 'sun' || motif.type === 'radiant')) return { ...motif, type }
  const kept = 'fill' in motif ? motif.fill : null
  const size = (fraction: number) => Math.max(1, Math.round(radius * fraction))
  switch (type) {
    case 'ring':
      return { type }
    case 'sun':
      return { type, rays: 16, length: size(0.6), style: 'mixed', fill: kept ?? GOLD }
    case 'radiant':
      return { type, rays: 32, length: size(0.3), style: 'straight', fill: kept ?? GOLD }
    case 'star':
      return { type, points: 8, inner: 0.35, shade: 0.45, rotation: 0, fill: kept ?? GOLD }
    case 'moon':
      return { type, phase: 0.35, rotation: 90, fill: kept ?? MOONLIGHT }
    case 'orbit':
      // a bead is too small for a texture
      return { type, beads: 8, size: size(0.08), fill: kept && kept.type !== 'texture' ? kept : PEARL }
    case 'asteroids':
      // a rock too
      return { type, rocks: 60, size: size(0.07), spread: size(0.06), seed: 1, fill: kept && kept.type !== 'texture' ? kept : ROCK }
  }
}
