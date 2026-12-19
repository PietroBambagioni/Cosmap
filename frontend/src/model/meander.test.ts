import { describe, expect, it } from 'vitest'
import { sample, segments } from './bezier'
import { meander } from './meander'
import type { PathNode, Point } from './types'

const node = (x: number, y: number): PathNode => ({ x, y, handleIn: null, handleOut: null })
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const straight = sample(segments([node(0, 0), node(600, 0)]))
const lengthOf = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + dist(p, points[i]!), 0)

describe('meander', () => {
  it('keeps the ends and the way the river leaves them', () => {
    const river = meander(straight, 1, 5, 11)
    expect(dist(river.points[0]!, { x: 0, y: 0 })).toBeLessThan(1e-9)
    expect(dist(river.points.at(-1)!, { x: 600, y: 0 })).toBeLessThan(1e-9)
    expect(river.tangents[0]).toEqual(straight.tangents[0])
    expect(river.tangents.at(-1)).toEqual(straight.tangents.at(-1))
    expect(river.lengths.at(-1)).toBeCloseTo(lengthOf(river.points), 6)
  })

  it('bends more the more it is asked to, yet keeps to the course', () => {
    const sinuosity = (amount: number) => lengthOf(meander(straight, amount, 5, 11).points) / 600
    expect(meander(straight, 0, 5, 11)).toBe(straight)
    expect(sinuosity(0.3)).toBeLessThan(sinuosity(0.6))
    expect(sinuosity(0.6)).toBeLessThan(sinuosity(1))
    expect(sinuosity(1)).toBeGreaterThan(1.2)
    // held in its belt: at the most it strays well under half its length off the course, whatever the seed
    for (let seed = 0; seed < 50; seed++) {
      for (const p of meander(straight, 1, 5, seed).points) expect(Math.abs(p.y)).toBeLessThan(0.4 * 600)
    }
  })

  it('is the same river for the same seed, another for another', () => {
    expect(meander(straight, 0.6, 5, 11)).toEqual(meander(straight, 0.6, 5, 11))
    expect(meander(straight, 0.6, 5, 12).points).not.toEqual(meander(straight, 0.6, 5, 11).points)
  })

  it('never crosses itself on a straight or a gently bent course', () => {
    const crossings = (p: Point[]) => {
      const side = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
      let n = 0
      for (let i = 0; i < p.length - 1; i++)
        for (let j = i + 2; j < p.length - 1; j++)
          if (side(p[i]!, p[i + 1]!, p[j]!) * side(p[i]!, p[i + 1]!, p[j + 1]!) < 0 && side(p[j]!, p[j + 1]!, p[i]!) * side(p[j]!, p[j + 1]!, p[i + 1]!) < 0) n++
      return n
    }
    const dip = sample(segments([node(-450, 0), { x: 0, y: 420, handleIn: { x: -150, y: 0 }, handleOut: { x: 150, y: 0 } }, node(450, 0)]))
    for (const course of [straight, dip])
      for (const amount of [0.6, 1])
        for (let seed = 0; seed < 20; seed++) expect(crossings(meander(course, amount, 7, seed).points)).toBe(0)
  })

  it('swings round a corner of its course without a jump', () => {
    const cornered = sample(segments([node(0, 0), node(300, 0), node(300, 300)]))
    const river = meander(cornered, 0.6, 5, 11)
    const step = river.lengths.at(-1)! / river.points.length
    for (let i = 1; i < river.points.length; i++) expect(dist(river.points[i]!, river.points[i - 1]!)).toBeLessThan(step * 4)
  })
})
