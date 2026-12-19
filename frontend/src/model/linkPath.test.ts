import { describe, expect, it } from 'vitest'
import { pathData } from './geometry'
import { sample, segments, smoothHandles, taperedOutline } from './bezier'
import { linkNodes } from './linkPath'

const A = { center: { x: 0, y: 0 }, radius: 10 }
const B = { center: { x: 100, y: 0 }, radius: 20 }
const straight = { via: [], sourceHandle: null, targetHandle: null }

describe('linkNodes', () => {
  it('clips a straight link to both circles', () => {
    const nodes = linkNodes(straight, A, B)
    expect(nodes.map((n) => [n.x, n.y])).toEqual([
      [10, 0],
      [80, 0],
    ])
    expect(pathData(nodes, false)).toBe('M10 0 L80 0')
  })

  it('aims the ends at the nearest via node', () => {
    const nodes = linkNodes({ ...straight, via: [{ x: 0, y: 50, handleIn: null, handleOut: null }] }, A, B)
    expect(nodes[0]).toMatchObject({ x: 0, y: 10 })
    const end = nodes[2]!
    expect(Math.hypot(end.x - 100, end.y)).toBeCloseTo(20)
    expect(end.x).toBeLessThan(100)
    expect(end.y).toBeGreaterThan(0)
  })

  it('uses an end handle as the end tangent', () => {
    const nodes = linkNodes({ ...straight, sourceHandle: { x: 0, y: -30 } }, A, B)
    expect(nodes[0]).toMatchObject({ x: 0, y: -10, handleOut: { x: 0, y: -30 } })
    expect(pathData(nodes, false)).toMatch(/^M0 -10 C0 -40 /)
  })

  it('follows the worlds when they move', () => {
    const moved = linkNodes(straight, { ...A, center: { x: 0, y: 100 } }, { ...B, center: { x: 0, y: 0 } })
    expect(moved.map((n) => [n.x, n.y])).toEqual([
      [0, 90],
      [0, 20],
    ])
  })
})

describe('taperedOutline', () => {
  it('narrows from the start width to the end width', () => {
    const sampled = sample(segments(linkNodes(straight, A, B)), 4)
    const d = taperedOutline(sampled, 10, 2)
    expect(d.startsWith('M10.00 5.00')).toBe(true) // left edge at the start: half of 10
    expect(d).toContain('L80.00 1.00 L80.00 -1.00') // the far end: half of 2 on each side
    expect(d.endsWith('L10.00 -5.00 Z')).toBe(true)
  })

  it('is empty for a degenerate path', () => {
    expect(taperedOutline({ points: [{ x: 0, y: 0 }], tangents: [{ x: 1, y: 0 }], lengths: [0] }, 4, 1)).toBe('')
  })
})

describe('smoothHandles', () => {
  it('points along the chord between the neighbours', () => {
    expect(smoothHandles({ x: 0, y: 0 }, { x: 100, y: 40 })).toEqual({
      handleIn: { x: -25, y: -10 },
      handleOut: { x: 25, y: 10 },
    })
  })
})
