import { describe, expect, it } from 'vitest'
import { boundsIndex, contentBounds, elementBounds } from './bounds'
import { newGroup, newImage, newLink, newOrnament, newWorld } from './factory'
import { testDoc } from './testDoc'
import type { MapDoc, MapElement } from './types'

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

describe('contentBounds', () => {
  const world = (x: number, y: number, groupId: string | null = null) => ({ ...newWorld('fg', { x, y }), groupId })

  it('holds every element, links and groups taken from their worlds, and the frame', () => {
    const group = newGroup('bg', 'G', { x: 0, y: 0 })
    const a = world(0, 0, group.id)
    const b = world(400, 100, group.id)
    const link = { ...newLink('fg', 'root', a.id, b.id), via: [{ x: 200, y: -300, handleIn: null, handleOut: null }] }
    const map: MapDoc = { ...testDoc().maps[0]!, elements: [group, link, a, b] }
    // worlds have a radius of 30; the link's bend reaches above them
    expect(contentBounds(map)).toEqual({ x: -30, y: -300, w: 460, h: 430 })
    // looked up in the index or in the map, a link's and a group's bounds are the same
    const index = boundsIndex(map)
    for (const e of map.elements) expect(elementBounds(map, e, index)).toEqual(elementBounds(map, e))
    expect(elementBounds(map, group, index)).toEqual({ x: -30, y: -30, w: 460, h: 160 })

    const submap: MapDoc = { ...map, parent: { mapId: 'up', elementId: 'w', frame: { center: { x: 0, y: 0 }, radius: 1000 } } }
    expect(contentBounds(submap)).toEqual({ x: -1000, y: -1000, w: 2000, h: 2000 })
  })

  it('reads each element a bounded number of times, however many links there are', () => {
    const n = 2000
    const worlds = Array.from({ length: n }, (_, i) => world(i * 10, 0))
    const links = worlds.slice(1).map((w, i) => newLink('fg', 'root', worlds[i]!.id, w.id))
    let reads = 0
    const elements = new Proxy<MapElement[]>([...links, ...worlds], {
      get: (target, key, receiver) => {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++
        return Reflect.get(target, key, receiver)
      },
    })
    const map: MapDoc = { ...testDoc().maps[0]!, elements }
    expect(contentBounds(map)).toEqual({ x: -30, y: -30, w: (n - 1) * 10 + 60, h: 60 })
    expect(reads).toBeLessThan(5 * elements.length)
  })
})
