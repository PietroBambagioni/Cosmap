import { describe, expect, it } from 'vitest'
import { contourPath, gradientNoise, isolineSegments, polylinePath, sampleGrid } from './contours'

describe('contours', () => {
  it('noise is deterministic per seed and continuous', () => {
    const a = gradientNoise(4)
    const b = gradientNoise(4)
    expect(a(1.3, 2.7)).toBe(b(1.3, 2.7))
    expect(gradientNoise(5)(1.3, 2.7)).not.toBe(a(1.3, 2.7))
    expect(Math.abs(a(1.3, 2.7) - a(1.3001, 2.7))).toBeLessThan(0.001)
  })

  it('draws lines inside the area, the same for the same seed', () => {
    const area = { x: -100, y: 50, w: 300, h: 200 }
    const d = contourPath(area, 10, 120, 7)
    expect(d).toBe(contourPath(area, 10, 120, 7))
    const numbers = d.replace(/[MLZ]/g, ' ').trim().split(/\s+/).map(Number)
    const coords = Array.from({ length: numbers.length / 2 }, (_, i) => [numbers[2 * i]!, numbers[2 * i + 1]!] as const)
    expect(coords.length).toBeGreaterThan(200)
    for (const [x, y] of coords) {
      expect(x).toBeGreaterThanOrEqual(area.x - 0.1)
      expect(x).toBeLessThanOrEqual(area.x + area.w + 10)
      expect(y).toBeGreaterThanOrEqual(area.y - 0.1)
      expect(y).toBeLessThanOrEqual(area.y + area.h + 10)
    }
  })

  it('caps the work on huge areas', () => {
    const d = contourPath({ x: 0, y: 0, w: 50_000, h: 50_000 }, 10, 120, 1)
    expect(d.length).toBeLessThan(3_000_000)
  })

  it('returns nothing for degenerate input', () => {
    expect(contourPath({ x: 0, y: 0, w: 0, h: 10 }, 10, 100, 1)).toBe('')
  })
})

describe('polylines', () => {
  const area = { x: 0, y: 0, w: 100, h: 100 }
  const subpaths = (d: string) => d.split('M').filter(Boolean)
  const pointsOf = (sub: string) => sub.replace(/[LZ]/g, ' ').trim().split(/\s+/).length / 2

  it('joins the pieces of each line into one polyline, straight lines down to their two ends', () => {
    // levels 1..20 cross the square diagonally (and none meets a sample exactly)
    const d = polylinePath(isolineSegments(sampleGrid(area, 2, (x, y) => (x + y + 5) / 10)), 0.01)
    expect(subpaths(d)).toHaveLength(20)
    for (const sub of subpaths(d)) expect(pointsOf(sub)).toBe(2)
  })

  it('closes the lines that come back round', () => {
    const d = polylinePath(isolineSegments(sampleGrid(area, 2, (x, y) => Math.hypot(x - 50.7, y - 50.3) / 10)), 0.01)
    // rings at radius 10..40 close inside the square; 50..70 run off it
    const closed = subpaths(d).filter((sub) => sub.endsWith('Z'))
    expect(closed).toHaveLength(4)
    for (const ring of closed) expect(pointsOf(ring)).toBeGreaterThan(8)
  })

  it('cuts the lines where the clip is negative', () => {
    const grid = sampleGrid(area, 2, (x) => x / 10)
    const clip = sampleGrid(area, 2, (_, y) => 50 - y).values
    // vertical lines from the top down to y = 50, each one piece
    for (const sub of subpaths(polylinePath(isolineSegments(grid, undefined, clip), 0.01))) {
      const n = sub.replace(/[LZ]/g, ' ').trim().split(/\s+/).map(Number)
      expect(Math.min(n[1]!, n[3]!)).toBeCloseTo(0)
      expect(Math.max(n[1]!, n[3]!)).toBeCloseTo(50)
    }
  })
})
