import { describe, expect, it } from 'vitest'
import { mapExits } from './exits'
import { cameraInside, cameraOutside, crossing, enclosingCircle, frameAbout, nesting, projectPoint } from './frame'
import { link, submap, testDoc, world } from './testDoc'
import type { ProjectDoc } from './types'

/**
 * root: Hub (radius 50, at 1000,0) opens `inner` (frame radius 500 about 0,0: ten times larger); Port (at -1000,0)
 * opens `side`; Gate, in `inner`, opens `deep` (frame radius 100 about 0,0, Gate's radius 20).
 */
function nested(): ProjectDoc {
  const doc = testDoc()
  doc.maps[0]!.elements = [world('Hub', 1000, 0, { radius: 50, submapId: 'inner' }), world('Port', -1000, 0, { radius: 50, submapId: 'side' })]
  const inner = submap('inner', 'root', 'Hub', [world('Gate', 200, 0, { radius: 20, submapId: 'deep' }), world('Throne', -200, 0)])
  inner.parent!.frame = { center: { x: 0, y: 0 }, radius: 500 }
  const side = submap('side', 'root', 'Port', [world('Pier', 0, 0)])
  side.parent!.frame = { center: { x: 0, y: 0 }, radius: 500 }
  const deep = submap('deep', 'inner', 'Gate', [world('Crypt', 0, 50)])
  deep.parent!.frame = { center: { x: 0, y: 0 }, radius: 100 }
  doc.maps.push(inner, side, deep)
  return doc
}

const close = (p: { x: number; y: number } | null, x: number, y: number) => {
  expect(p).not.toBeNull()
  expect(p!.x).toBeCloseTo(x, 6)
  expect(p!.y).toBeCloseTo(y, 6)
}

describe('frames', () => {
  it('encloses circles from their bounding box, with a margin', () => {
    const c = enclosingCircle([
      { center: { x: 100, y: 0 }, radius: 20 },
      { center: { x: 300, y: 0 }, radius: 40 },
    ], 10)
    // the box spans 80..340: centered at 210, the far edge 130 away
    expect(c).toEqual({ center: { x: 210, y: 0 }, radius: 140 })
    expect(enclosingCircle([])).toBeNull()
    expect(frameAbout([])).toEqual({ center: { x: 0, y: 0 }, radius: 400 })
  })

  it('places a point of any map in any other, through the openers', () => {
    const doc = nested()
    // the frame's center is the opener's center; its edge the opener's edge
    close(projectPoint(doc, 'inner', { x: 0, y: 0 }, 'root'), 1000, 0)
    close(projectPoint(doc, 'inner', { x: 500, y: 0 }, 'root'), 1050, 0)
    close(projectPoint(doc, 'root', { x: 1050, y: 0 }, 'inner'), 500, 0)
    // two levels down: Crypt (0,50 in deep) is inside Gate (200,0, radius 20 in inner)
    close(projectPoint(doc, 'deep', { x: 0, y: 50 }, 'inner'), 200, 10)
    close(projectPoint(doc, 'deep', { x: 0, y: 50 }, 'root'), 1020, 1)
    // between siblings, through the root: Pier (0,0 in side) is Port's center, far to the left of Hub
    close(projectPoint(doc, 'side', { x: 0, y: 0 }, 'inner'), -20000, 0)
    expect(projectPoint(doc, 'nowhere', { x: 0, y: 0 }, 'root')).toBeNull()
  })

  it('draws a link into the opener when it leads down, through a door when it leads out', () => {
    const doc = nested()
    doc.maps[0]!.elements.push(link('down-two', ['root', 'Port'], ['deep', 'Crypt']))
    doc.maps[1]!.elements.push(
      link('across', ['inner', 'Throne'], ['side', 'Pier']),
      link('home', ['inner', 'Gate'], ['root', 'Hub']),
      link('down', ['inner', 'Throne'], ['deep', 'Crypt']),
    )
    const at = (mapId: string, linkId: string) => {
      const map = doc.maps.find((m) => m.id === mapId)!
      const exit = mapExits(doc, map).find((x) => x.link.id === linkId)!
      return crossing(doc, map, exit)
    }
    // in the root, the way to Crypt goes into Hub; in inner, Throne's goes into Gate
    expect(at('root', 'down-two')).toEqual({ kind: 'inward', circle: { center: { x: 1000, y: 0 }, radius: 50 } })
    expect(at('inner', 'down')).toEqual({ kind: 'inward', circle: { center: { x: 200, y: 0 }, radius: 20 } })
    // in inner, Throne's way to Pier leaves on the left, toward Port
    const across = at('inner', 'across')!
    expect(across.kind).toBe('door')
    if (across.kind === 'door') close(across.at, -500, 0)
    // in deep, the way to Port leaves on the side Port lies: left
    const out = at('deep', 'down-two')!
    if (out.kind !== 'door') throw new Error('expected a door')
    expect(out.normal.x).toBeLessThan(-0.99)
    // Gate's way to its own parent's opener: Hub projects to the frame's center, so the door is on Gate's side
    const home = at('inner', 'home')!
    if (home.kind !== 'door') throw new Error('expected a door')
    close(home.at, 500, 0)
  })

  it('turns a door by the end handle, and leaves out a way into the world’s own submap', () => {
    const doc = nested()
    doc.maps[1]!.elements.push(link('across', ['inner', 'Throne'], ['side', 'Pier'], { sourceHandle: { x: 0, y: 30 } }))
    doc.maps[0]!.elements.push(link('in', ['root', 'Hub'], ['inner', 'Throne']))
    const inner = doc.maps[1]!
    const door = crossing(doc, inner, mapExits(doc, inner).find((x) => x.link.id === 'across')!)!
    if (door.kind !== 'door') throw new Error('expected a door')
    close(door.at, 0, 500)
    const root = doc.maps[0]!
    expect(crossing(doc, root, mapExits(doc, root).find((x) => x.link.id === 'in')!)).toBeNull()
  })

  it('enters and leaves a submap with the view unchanged', () => {
    const doc = nested()
    const n = nesting(doc, doc.maps[1]!)!
    const outside = { x: 900, y: -60, zoom: 4 }
    const inside = cameraInside(n, outside)
    expect(inside.zoom).toBeCloseTo(0.4)
    // a point on the opener's edge, on screen, is the frame's edge
    const screen = (c: typeof outside, p: { x: number; y: number }) => ({ x: (p.x - c.x) * c.zoom, y: (p.y - c.y) * c.zoom })
    close(screen(inside, { x: 500, y: 0 }), screen(outside, { x: 1050, y: 0 }).x, screen(outside, { x: 1050, y: 0 }).y)
    const back = cameraOutside(n, inside)
    close(back, outside.x, outside.y)
    expect(back.zoom).toBeCloseTo(outside.zoom)
  })
})
