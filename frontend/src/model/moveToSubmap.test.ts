import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { moveToSubmap } from './commands'
import { findElement, getMap } from './selectors'
import { group, link, submap, testDoc, text, world } from './testDoc'
import type { Link, ProjectDoc } from './types'

/** a and b in group g, joined by ab (with text on it); bc to c, which stays; d opens `inner`, where i links to a. */
function cosmos(): ProjectDoc {
  const doc = testDoc()
  doc.maps[0]!.elements = [
    world('a', 0, 0, { groupId: 'g' }),
    world('b', 100, 0, { groupId: 'g' }),
    world('c', 300, 0),
    world('d', -300, 0, { submapId: 'inner' }),
    group('g'),
    link('ab', ['root', 'a'], ['root', 'b']),
    link('bc', ['root', 'b'], ['root', 'c']),
    text('on-ab', { type: 'link', linkId: 'ab', offset: 0.5, dy: 0 }),
    text('on-bc', { type: 'link', linkId: 'bc', offset: 0.5, dy: 0 }),
  ]
  doc.maps.push(submap('inner', 'root', 'd', [world('i', 0, 0), link('ia', ['inner', 'i'], ['root', 'a'])]))
  return doc
}

const linkOf = (doc: ProjectDoc, id: string) => findElement(doc, id)!.element as Link
const ids = (doc: ProjectDoc, mapId: string) => getMap(doc, mapId)!.elements.map((e) => e.id)

describe('moveToSubmap', () => {
  it('moves elements into a new submap, framed about them, keeping what they join', () => {
    let opener: string | null = null
    const next = produce(cosmos(), (d) => {
      opener = moveToSubmap(d, 'root', ['a', 'b'], { kind: 'new', name: 'Hollow' })
    })
    const w = findElement(next, opener!)!.element
    if (w.kind !== 'world') throw new Error('expected a world')
    const sub = getMap(next, w.submapId!)!
    expect(w.name).toBe('Hollow')
    expect(sub.parent).toEqual({ mapId: 'root', elementId: w.id, frame: { center: { x: 50, y: 0 }, radius: 140 } })
    // the link between them and its text go along, in place; the one to c stays, now across the maps
    expect(ids(next, sub.id)).toEqual(['a', 'b', 'ab', 'on-ab'])
    expect(findElement(next, 'a')!.element).toMatchObject({ center: { x: 0, y: 0 }, groupId: null })
    expect(linkOf(next, 'bc')).toMatchObject({ source: { mapId: sub.id, worldId: 'b' }, target: { mapId: 'root', worldId: 'c' } })
    expect(linkOf(next, 'ia').target).toEqual({ mapId: sub.id, worldId: 'a' })
    expect(ids(next, 'root')).toEqual(['c', 'd', 'g', 'bc', 'on-bc', w.id])
    // every element sits on a layer of its new map
    const layers = new Set(sub.layers.map((l) => l.id))
    expect(sub.elements.every((e) => layers.has(e.layerId))).toBe(true)
  })

  it('takes a group’s members along, and sets down text parted from its link', () => {
    const next = produce(cosmos(), (d) => void moveToSubmap(d, 'root', ['g', 'on-bc'], { kind: 'new', name: 'Shoal' }))
    const sub = next.maps.at(-1)!
    expect(ids(next, sub.id)).toEqual(['a', 'b', 'g', 'ab', 'on-ab', 'on-bc'])
    expect(findElement(next, 'a')!.element).toMatchObject({ groupId: 'g' })
    expect(findElement(next, 'on-bc')!.element).toMatchObject({ placement: { type: 'point', x: 200, y: 0 } })
  })

  it('moves into an existing submap about its frame, and never moves its opener in', () => {
    const next = produce(cosmos(), (d) => void moveToSubmap(d, 'root', ['c', 'd'], { kind: 'existing', mapId: 'inner' }))
    expect(ids(next, 'inner')).toEqual(['i', 'ia', 'c'])
    // c alone: its frame's center is c's center, put at inner's frame center
    expect(findElement(next, 'c')!.element).toMatchObject({ center: { x: 0, y: 0 } })
    expect(linkOf(next, 'bc').target).toEqual({ mapId: 'inner', worldId: 'c' })
    expect(ids(next, 'root')).toContain('d')
  })

  it('moves a link stored apart from both its ends, and re-hangs submaps the moved elements open', () => {
    const doc = cosmos()
    doc.maps[0]!.elements.push(link('di', ['root', 'd'], ['inner', 'i']))
    const next = produce(doc, (d) => void moveToSubmap(d, 'root', ['d'], { kind: 'new', name: 'Outer' }))
    const sub = next.maps.find((m) => m.name === 'Outer')!
    expect(getMap(next, 'inner')!.parent!.mapId).toBe(sub.id)
    expect(ids(next, sub.id)).toEqual(['d', 'di'])
    expect(produce(cosmos(), (d) => void moveToSubmap(d, 'root', ['ab'], { kind: 'new', name: 'x' }))).toEqual(cosmos())
  })
})
