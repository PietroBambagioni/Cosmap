import { describe, expect, it } from 'vitest'
import { circlePolygon, rectPolygon } from './geometry'
import { hatchBand, seaPattern, signedDistance, stipplePattern, valueAt } from './shore'

type Seg = [number, number, number, number]

/** The points of each subpath of path data made of `M`, `L`, coordinates and `Z`. */
const polylinesOf = (d: string): [number, number][][] =>
  d
    .split('M')
    .filter(Boolean)
    .map((sub) => {
      const n = sub.replace(/[LZ]/g, ' ').trim().split(/\s+/).map(Number)
      return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i]!, n[2 * i + 1]!] as [number, number])
    })

const segmentsOf = (d: string): Seg[] => polylinesOf(d).flatMap((pts) => pts.slice(1).map((p, i) => [pts[i]![0], pts[i]![1], p[0], p[1]] as Seg))

/** Dot centres: each dot starts at its left edge, `M(x - r) y a r ...`. */
const dotsOf = (d: string) => [...d.matchAll(/M(-?[\d.]+) (-?[\d.]+)a([\d.]+)/g)].map((m) => ({ x: Number(m[1]) + Number(m[3]), y: Number(m[2]) }))

/** How close to the radial direction a segment around the origin runs: 0 along a circle, 1 straight outward. */
function radialness([x1, y1, x2, y2]: Seg): number {
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  const len = Math.hypot(x2 - x1, y2 - y1) * Math.hypot(mx, my)
  return len === 0 ? 0 : Math.abs((x2 - x1) * mx + (y2 - y1) * my) / len
}

const R = 200
const circle = circlePolygon({ x: 0, y: 0 }, R, 180)

describe('signed distance', () => {
  it('is the distance to the nearest edge, positive inside and negative outside', () => {
    const grid = signedDistance(rectPolygon({ x: 0, y: 0, w: 100, h: 100 }), { x: -40, y: -40, w: 180, h: 180 }, 2)
    for (const [x, y, expected] of [
      [50, 50, 50],
      [10, 50, 10],
      [50, 95, 5],
      [-20, 50, -20],
      [130, 130, -Math.hypot(30, 30)],
    ] as const) {
      expect(Math.abs(valueAt(grid, x, y) - expected)).toBeLessThanOrEqual(1.5)
    }
  })
})

describe('sea', () => {
  const sea = seaPattern(circle, 1, 3)!
  const segs = segmentsOf(sea.lines)

  it('frays the coast: closed rings, all within about a line of the edge', () => {
    const rings = polylinesOf(sea.coast)
    expect(sea.coast.split('M').filter(Boolean).every((ring) => ring.endsWith('Z'))).toBe(true)
    const radii = rings.flat().map(([x, y]) => Math.hypot(x, y))
    expect(radii.length).toBeGreaterThan(100)
    for (const r of radii) expect(Math.abs(r - R)).toBeLessThan(1.5 * sea.gap)
    // a smooth circle would keep to its radius
    const spread = Math.sqrt(radii.reduce((sum, r) => sum + (r - R) ** 2, 0) / radii.length)
    expect(spread).toBeGreaterThan(0.2 * sea.gap)
  })

  it('runs its lines across the coast, not along it', () => {
    // the contour lines of a relief would follow the coast; waves meet it at every angle
    const atShore = segs.filter(([x1, y1, x2, y2]) => Math.abs(Math.hypot((x1 + x2) / 2, (y1 + y2) / 2) - R) < 2 * sea.gap)
    expect(atShore.length).toBeGreaterThan(100)
    expect(atShore.filter((s) => radialness(s) > 0.5).length / atShore.length).toBeGreaterThan(0.4)
  })

  it('lays its lines in a few bands of parallel lines', () => {
    // the length of line in each 10 degree span of direction: rings would spread it evenly over all 18
    const spans = new Array<number>(18).fill(0)
    for (const [x1, y1, x2, y2] of segs) {
      const angle = (Math.atan2(y2 - y1, x2 - x1) + Math.PI) % Math.PI
      spans[Math.min(17, Math.floor(angle / (Math.PI / 18)))]! += Math.hypot(x2 - x1, y2 - y1)
    }
    const total = spans.reduce((a, b) => a + b, 0)
    const top = spans.toSorted((a, b) => b - a).slice(0, 6).reduce((a, b) => a + b, 0)
    expect(top / total).toBeGreaterThan(0.6)
  })

  it('stops its lines at the frayed coast', () => {
    for (const [x, y] of polylinesOf(sea.lines).flat()) expect(Math.hypot(x, y)).toBeLessThan(R + 1.5 * sea.gap)
  })

  it('scatters specks all over the sea, a few drifting past the coast', () => {
    const radii = dotsOf(sea.dots).map((p) => Math.hypot(p.x, p.y))
    const inside = radii.filter((r) => r < R)
    expect(inside.length).toBeGreaterThan(100)
    // the inner half of the radius is a quarter of the area
    expect(inside.filter((r) => r < R / 2).length / inside.length).toBeGreaterThan(0.15)
    expect(radii.length).toBeGreaterThan(inside.length)
    for (const r of radii) expect(r).toBeLessThan(R + 4.5 * sea.gap)
  })

  it('is the same for the same seed, and nothing for an outline that encloses nothing', () => {
    expect(seaPattern(circle, 1, 3)).toEqual(sea)
    expect(seaPattern(circle, 1, 4)!.lines).not.toBe(sea.lines)
    expect(seaPattern([{ x: 0, y: 0 }, { x: 10, y: 10 }], 1, 1)).toBeNull()
  })

  it('caps the work on huge shapes', () => {
    const huge = seaPattern(rectPolygon({ x: 0, y: 0, w: 50_000, h: 50_000 }), 1, 1)!
    expect(huge.coast.length + huge.lines.length + huge.dots.length).toBeLessThan(2_000_000)
  })
})

describe('hatch band', () => {
  it('rings the middle of the shape about a band (22) in from the edge, wavering', () => {
    const { middle, bounds } = hatchBand(circle, 1, 2)!
    expect(middle.split('M').filter(Boolean).every((ring) => ring.endsWith('Z'))).toBe(true)
    const radii = polylinesOf(middle).flat().map(([x, y]) => Math.hypot(x, y))
    expect(radii.length).toBeGreaterThan(50)
    for (const r of radii) {
      expect(R - r).toBeGreaterThan(22 * 0.6 - 4)
      expect(R - r).toBeLessThan(22 * 1.4 + 4)
    }
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(5)
    expect(bounds.x).toBeLessThan(-R)
    expect(bounds.x + bounds.w).toBeGreaterThan(R)
  })

  it('leaves no middle in a shape all band, and nothing for an outline that encloses nothing', () => {
    expect(hatchBand(rectPolygon({ x: 0, y: 0, w: 24, h: 400 }), 1, 2)!.middle).toBe('')
    expect(hatchBand([{ x: 0, y: 0 }, { x: 5, y: 5 }], 1, 2)).toBeNull()
  })
})

describe('stipple', () => {
  it('is dense along the inside of the edge and thins towards the middle', () => {
    const { dots } = stipplePattern(circle, 1, 5)!
    const radii = dotsOf(dots).map((p) => Math.hypot(p.x, p.y))
    // inside, give or take half of the distance grid's 4-unit cell; the renderer clips them to the shape anyway
    for (const r of radii) expect(r).toBeLessThan(R + 2)
    const density = (from: number, to: number) => radii.filter((r) => r >= from && r < to).length / (Math.PI * (to * to - from * from))
    expect(density(R - 16, R)).toBeGreaterThan(density(0, R - 80) * 4)
    expect(density(0, R - 80)).toBeGreaterThan(0)
  })

  it('is nothing for an outline that encloses nothing', () => {
    expect(stipplePattern([{ x: 0, y: 0 }], 1, 1)).toBeNull()
  })
})
