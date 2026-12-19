import { describe, expect, it } from 'vitest'
import { elementBounds } from './bounds'
import { newImage, newOrnament } from './factory'
import { testDoc } from './testDoc'

describe('elementBounds', () => {
  const map = testDoc().maps[0]!
  const image = (rotation: number) => ({ ...newImage('bg', { x: 10, y: 20 }, 'data:image/svg+xml;base64,', 200, 100), rotation })

  it('is the box of an image, turned with it', () => {
    expect(elementBounds(map, image(0))).toEqual({ x: -90, y: -30, w: 200, h: 100 })
    const quarter = elementBounds(map, image(90))!
    expect(quarter.w).toBeCloseTo(100)
    expect(quarter.h).toBeCloseTo(200)
    expect(quarter.x).toBeCloseTo(-40)
    expect(quarter.y).toBeCloseTo(-80)
    // at 45 degrees each side reaches (200 + 100) / sqrt(2) across
    const diagonal = elementBounds(map, image(45))!
    expect(diagonal.w).toBeCloseTo(300 / Math.SQRT2)
    expect(diagonal.h).toBeCloseTo(300 / Math.SQRT2)
  })

  it('reaches past the radius of an ornament as far as the rays of a sun', () => {
    const ring = newOrnament('bg', { x: 0, y: 0 }, 100)
    expect(elementBounds(map, ring)).toEqual({ x: -100, y: -100, w: 200, h: 200 })
    // the ring is 3 wide with a gap of 8: its outer edge is at 105.5
    const sun = { ...ring, motif: { type: 'sun', rays: 12, length: 40, style: 'straight', fill: { type: 'solid', color: '#fff' } } } as const
    expect(elementBounds(map, sun)).toEqual({ x: -145.5, y: -145.5, w: 291, h: 291 })
  })
})
