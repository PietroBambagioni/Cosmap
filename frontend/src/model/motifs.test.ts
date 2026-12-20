import { describe, expect, it } from 'vitest'
import { asteroidRocks, convertMotif, crescentShape, motifReach, spreadAngles, starShape, sunShape, type AsteroidsMotif } from './motifs'
import type { Ornament, Point } from './types'

const center = { x: 10, y: -20 }
const gold = { type: 'solid', color: '#f2c45a' } as const
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
/** Clockwise degrees from 12 o'clock of `p` seen from `c`. */
const bearing = (c: Point, p: Point) => ((Math.atan2(p.x - c.x, c.y - p.y) * 180) / Math.PI + 360) % 360

function area(points: readonly Point[]): number {
  let twice = 0
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!
    twice += p.x * q.y - q.x * p.y
  })
  return Math.abs(twice) / 2
}

/** The vertices of every closed polygon in a path of M, L and Z (arc subpaths are skipped). */
function polygons(d: string): Point[][] {
  return d
    .split('Z')
    .filter((part) => part.includes('L') && !part.includes('A'))
    .map((part) => {
      const n = part.replace(/[ML]/g, ' ').trim().split(/\s+/).map(Number)
      return Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[2 * i]!, y: n[2 * i + 1]! }))
    })
}

function ornament(motif: Ornament['motif'], extra: Partial<Ornament> = {}): Ornament {
  return {
    kind: 'ornament', id: 'o', layerId: 'bg', minZoom: null, maxZoom: null, center, radius: 100, startAngle: 0, endAngle: 360,
    stroke: { paint: gold, width: 4, dash: null, opacity: 1 }, doubleGap: 10, glow: null, ticks: null, motif, spin: 0, ...extra,
  }
}

describe('spreadAngles', () => {
  it('starts on the start of a whole circle, and centres each share on a part', () => {
    expect(spreadAngles(0, 360, 4)).toEqual([0, 90, 180, 270])
    expect(spreadAngles(-90, 90, 3)).toEqual([-60, 0, 60])
  })
})

describe('sun', () => {
  const motif = { type: 'sun', rays: 16, length: 50, style: 'mixed', fill: gold } as const

  it('has a ray for each share, reaching exactly as far as its bounds say', () => {
    const o = ornament(motif)
    const rays = polygons(sunShape(o, motif).d)
    expect(rays).toHaveLength(16)
    const reach = Math.max(...rays.flat().map((p) => dist(p, center)))
    // paths keep two decimals
    expect(reach).toBeCloseTo(o.radius + motifReach(o), 1)
    // the edge of the lines, plus the long rays
    expect(motifReach(o)).toBe(10 / 2 + 4 / 2 + 50)
    // every ray starts inside the disc, so no gap shows at its foot
    for (const ray of rays) expect(Math.min(...ray.map((p) => dist(p, center)))).toBeLessThan(o.radius)
  })

  it('alternates long and short rays when straight', () => {
    const straight = { ...motif, style: 'straight' } as const
    const tips = polygons(sunShape(ornament(straight), straight).d).map((ray) => Math.max(...ray.map((p) => dist(p, center))))
    expect(tips[0]).toBeCloseTo(107 + 50, 1)
    expect(tips[1]).toBeCloseTo(107 + 50 * 0.55, 1)
  })

  it('rises over a half arc: a sector for the disc, the rays all above the horizon', () => {
    const o = ornament(motif, { startAngle: -90, endAngle: 90 })
    const { d, outline } = sunShape(o, motif)
    expect(d.startsWith(`M${center.x} ${center.y}L`)).toBe(true)
    for (const p of polygons(d).flat()) expect(p.y).toBeLessThanOrEqual(center.y + 1e-9)
    expect(area(outline)).toBeCloseTo((Math.PI * 100 * 100) / 2, -2)
  })
})

describe('radiant ring', () => {
  const motif = { type: 'radiant', rays: 24, length: 30, style: 'mixed', fill: gold } as const

  it('is the rays alone, standing on the outer edge of the lines and reaching as far as its bounds say', () => {
    const o = ornament(motif)
    const { d } = sunShape(o, motif)
    expect(d).not.toContain('A')
    const rays = polygons(d)
    expect(rays).toHaveLength(24)
    const distances = rays.flat().map((p) => dist(p, center))
    // radius 100, gap 10, line 4: the outer line's edge is at 107
    expect(Math.min(...distances)).toBeCloseTo(107, 1)
    expect(Math.max(...distances)).toBeCloseTo(o.radius + motifReach(o), 1)
    expect(motifReach(o)).toBe(7 + 30)
  })

  it('takes the rays of a sun turned into it, and gives them back', () => {
    const sun = { type: 'sun', rays: 12, length: 50, style: 'flame', fill: gold } as const
    const ring = convertMotif(sun, 'radiant', 100)
    expect(ring).toEqual({ ...sun, type: 'radiant' })
    expect(convertMotif(ring, 'sun', 100)).toEqual(sun)
    expect(convertMotif({ type: 'ring' }, 'radiant', 100)).toMatchObject({ type: 'radiant', rays: 32, length: 30, style: 'straight' })
  })
})

describe('star', () => {
  it('alternates tips on the radius with notches on the inner radius, the first tip turned by the rotation', () => {
    const { outline, shaded, ridges } = starShape(center, 80, 5, 0.4, 30)
    expect(outline).toHaveLength(10)
    outline.forEach((p, i) => expect(dist(p, center)).toBeCloseTo(i % 2 ? 32 : 80, 6))
    expect(bearing(center, outline[0]!)).toBeCloseTo(30, 6)
    expect(bearing(center, outline[1]!)).toBeCloseTo(30 + 36, 6)
    expect(polygons(shaded)).toHaveLength(5)
    expect(ridges.match(/M/g)).toHaveLength(5)
  })
})

describe('moon', () => {
  it('is the disc less an equal disc moved across: the lune, facing the rotation', () => {
    const R = 60
    for (const [phase, rotation] of [[0.35, 90], [0.7, 200]] as const) {
      const { d, outline } = crescentShape(center, R, phase, rotation)
      const shift = 2 * R * phase
      const overlap = 2 * R * R * Math.acos(shift / (2 * R)) - (shift / 2) * Math.sqrt(4 * R * R - shift * shift)
      expect(area(outline) / (Math.PI * R * R - overlap)).toBeCloseTo(1, 2)
      for (const p of outline) expect(dist(p, center)).toBeLessThanOrEqual(R + 1e-9)
      // along the way the rotation faces, the lit edge reaches the rim and the horns sit back at half the shift
      const a = (rotation * Math.PI) / 180
      const along = outline.map((p) => (p.x - center.x) * Math.sin(a) - (p.y - center.y) * Math.cos(a))
      expect(Math.max(...along)).toBeCloseTo(R, 6)
      expect(Math.min(...along)).toBeCloseTo(-shift / 2, 6)
      expect(d).toMatch(/^M.+A.+A.+Z$/)
    }
  })

  it('is the whole disc when full', () => {
    expect(area(crescentShape(center, 50, 1, 0).outline)).toBeCloseTo(Math.PI * 2500, -2)
  })
})

describe('asteroids', () => {
  const belt: AsteroidsMotif = { type: 'asteroids', rocks: 80, size: 10, spread: 8, seed: 3, fill: gold }

  it('scatters rocks along the ring at uneven gaps, some overlapping, all within the reach of its bounds', () => {
    const o = ornament(belt)
    const rocks = asteroidRocks(o, belt)
    expect(rocks).toHaveLength(80)
    for (const rock of rocks) {
      expect(Math.abs(dist(rock.center, center) - o.radius)).toBeLessThanOrEqual(belt.spread + 1e-9)
      expect(rock.size).toBeLessThanOrEqual(belt.size)
      const n = rock.d.replace(/[MQZ]/g, ' ').trim().split(/\s+/).map(Number)
      for (let i = 0; i < n.length; i += 2) expect(dist({ x: n[i]!, y: n[i + 1]! }, center)).toBeLessThanOrEqual(o.radius + motifReach(o) + 0.01)
    }
    // gaps at random: some tight, some wide, nothing like an even spacing
    const angles = rocks.map((r) => bearing(center, r.center)).sort((a, b) => a - b)
    const gaps = angles.map((a, i) => ((angles[(i + 1) % angles.length]! - a + 360) % 360))
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length)
    expect(sd / mean).toBeGreaterThan(0.6)
    const overlapping = rocks.filter((r, i) => rocks.some((q, j) => j !== i && dist(r.center, q.center) < r.size + q.size))
    expect(overlapping.length).toBeGreaterThan(8)
  })

  it('keeps to a part of the ring, and the same seed gives the same belt', () => {
    const half = ornament(belt, { startAngle: -90, endAngle: 90 })
    for (const rock of asteroidRocks(half, belt)) expect(rock.center.y).toBeLessThan(center.y + belt.spread)
    expect(asteroidRocks(half, belt)).toEqual(asteroidRocks(half, belt))
    expect(asteroidRocks(half, { ...belt, seed: 4 })).not.toEqual(asteroidRocks(half, belt))
  })
})

describe('convertMotif', () => {
  it('keeps the fill across motifs, but gives beads no texture', () => {
    const textured = { type: 'texture', preset: 'parchment', base: '#ece3c6', ink: '#b9a77a', scale: 1, seed: 3, opacity: 0.8 } as const
    const sun = convertMotif({ type: 'ring' }, 'sun', 100)
    expect(sun).toMatchObject({ type: 'sun', length: 60, fill: gold })
    const moon = convertMotif({ type: 'star', points: 5, inner: 0.4, shade: 0, rotation: 0, fill: textured }, 'moon', 100)
    expect(moon).toMatchObject({ type: 'moon', fill: textured })
    expect(convertMotif(moon, 'orbit', 100)).toMatchObject({ type: 'orbit', size: 8, fill: { type: 'radial' } })
    expect(convertMotif(moon, 'ring', 100)).toEqual({ type: 'ring' })
    expect(convertMotif(moon, 'moon', 100)).toBe(moon)
    // sizes stay positive on the smallest ornament
    expect(convertMotif(moon, 'orbit', 0.5)).toMatchObject({ size: 1 })
  })
})
