import { describe, expect, it } from 'vitest'
import { mapExits } from './exits'
import { link, submap, testDoc, world } from './testDoc'

describe('mapExits', () => {
  it('finds cross-map links from both sides, wherever they are stored', () => {
    const doc = testDoc()
    doc.maps[0]!.elements = [world('a', 0, 0, { submapId: 'sub' }), link('stored-up', ['root', 'a'], ['sub', 's1'], { sourceHandle: { x: 0, y: 10 } })]
    doc.maps.push(submap('sub', 'root', 'a', [world('s1', 0, 0), world('s2', 50, 0), link('stored-down', ['sub', 's2'], ['root', 'a']), link('inner', ['sub', 's1'], ['sub', 's2'])]))
    const root = mapExits(doc, doc.maps[0]!)
    expect(root.map((x) => [x.link.id, x.local.id, x.otherMapId, x.otherWorldId])).toEqual([
      ['stored-down', 'a', 'sub', 's2'],
      ['stored-up', 'a', 'sub', 's1'],
    ])
    // the end handle sets the direction (straight down); otherwise exits fan out by index
    expect(root[1]!.angle).toBe(90)
    expect(root[0]!.angle).toBe(-60)
    const sub = mapExits(doc, doc.maps[1]!)
    expect(sub.map((x) => [x.link.id, x.local.id, x.otherWorldId])).toEqual([
      ['stored-down', 's2', 'a'],
      ['stored-up', 's1', 'a'],
    ])
  })

  it('finds links to any map: a grandchild to the root, a sibling to a sibling', () => {
    const doc = testDoc()
    doc.maps[0]!.elements = [world('a', 0, 0, { submapId: 'left' }), world('b', 100, 0, { submapId: 'right' })]
    doc.maps.push(
      submap('left', 'root', 'a', [world('l1', 0, 0, { submapId: 'deep' }), link('across', ['left', 'l1'], ['right', 'r1'])]),
      submap('right', 'root', 'b', [world('r1', 0, 0)]),
      submap('deep', 'left', 'l1', [world('d1', 0, 0), link('up-two', ['deep', 'd1'], ['root', 'b'])]),
    )
    const ends = (mapId: string) => mapExits(doc, doc.maps.find((m) => m.id === mapId)!).map((x) => [x.link.id, x.local.id, x.otherMapId, x.otherWorldId])
    expect(ends('root')).toEqual([['up-two', 'b', 'deep', 'd1']])
    expect(ends('right')).toEqual([['across', 'r1', 'left', 'l1']])
    expect(ends('deep')).toEqual([['up-two', 'd1', 'root', 'b']])
  })
})
