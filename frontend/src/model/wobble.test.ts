import { describe, expect, it } from 'vitest'
import { sample, segments } from './bezier'
import { linkLine } from './linkPath'
import type { PathNode } from './types'
import { wobble } from './wobble'

const node = (x: number, y: number): PathNode => ({ x, y, handleIn: null, handleOut: null })
const straight = sample(segments([node(0, 0), node(600, 0)]))

describe('wobble', () => {
  it('keeps the ends on the course, leaving as it does', () => {
    const w = wobble(straight, 0.5, 9, 7)
    expect(w.points[0]).toEqual({ x: 0, y: 0 })
    expect(w.points.at(-1)!.x).toBeCloseTo(600, 9)
    expect(w.points.at(-1)!.y).toBeCloseTo(0, 9)
    expect(w.tangents[0]).toEqual(straight.tangents[0])
    expect(w.swell[0]).toBe(1)
    expect(w.swell.at(-1)).toBeCloseTo(1, 9)
  })

  it('moves the line across by about amount times width times 1.5, and no more than twice that', () => {
    for (let seed = 0; seed < 30; seed++) {
      const ys = wobble(straight, 0.5, 9, seed).points.map((p) => Math.abs(p.y))
      expect(Math.max(...ys)).toBeLessThan(2 * 0.5 * 9 * 1.5)
      expect(Math.max(...ys)).toBeGreaterThan(0.15 * 0.5 * 9 * 1.5)
    }
  })

  it('swells and thins the line, within bounds', () => {
    const swell = Array.from({ length: 30 }, (_, seed) => wobble(straight, 0.5, 9, seed).swell).flat()
    expect(Math.min(...swell)).toBeGreaterThanOrEqual(0.3)
    expect(Math.max(...swell)).toBeLessThanOrEqual(1.8)
    expect(Math.max(...swell) - Math.min(...swell)).toBeGreaterThan(0.3)
  })

  it('bends smoothly, as a root does: no sharp turn between neighbouring points', () => {
    const { points } = wobble(straight, 0.5, 9, 3)
    for (let i = 1; i < points.length - 1; i++) {
      const a = Math.atan2(points[i]!.y - points[i - 1]!.y, points[i]!.x - points[i - 1]!.x)
      const b = Math.atan2(points[i + 1]!.y - points[i]!.y, points[i + 1]!.x - points[i]!.x)
      expect(Math.abs(b - a)).toBeLessThan((15 * Math.PI) / 180)
    }
  })

  it('is the same for the same seed, the course itself at amount 0', () => {
    expect(wobble(straight, 0.5, 9, 11)).toEqual(wobble(straight, 0.5, 9, 11))
    expect(wobble(straight, 0.5, 9, 11).points).not.toEqual(wobble(straight, 0.5, 9, 12).points)
    const still = wobble(straight, 0, 9, 11)
    expect(still.points).toBe(straight.points)
    expect(still.swell.every((s) => s === 1)).toBe(true)
  })
})

describe('linkLine', () => {
  const look = { meander: 0, wobble: 0, width: 9, endWidth: 1.5 }

  it('draws a plain course as its bezier, with no swell', () => {
    const line = linkLine([{ ...node(0, 0), handleOut: { x: 100, y: -100 } }, node(600, 0)], 'l', look)
    expect(line.d).toMatch(/C/)
    expect(line.swell).toBeNull()
  })

  it('draws a wobbling one as a polyline, with a swell at every point', () => {
    const line = linkLine([node(0, 0), node(600, 0)], 'l', { ...look, wobble: 0.5 })
    expect(line.d).not.toMatch(/C/)
    expect(line.swell).toHaveLength(line.sampled.points.length)
  })
})
