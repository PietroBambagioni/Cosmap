import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { deleteElements, pasteElements, translateElements } from './commands'
import { newImage } from './factory'
import { findElement, getMap } from './selectors'
import { EMPTY_WORLD_LOOK } from './styles'
import { group, link, submap, testDoc, text, world } from './testDoc'
import type { ProjectDoc } from './types'

function cosmos(): ProjectDoc {
  const doc = testDoc()
  doc.maps[0]!.elements = [
    world('a', 0, 0, { groupId: 'g', submapId: 'inner' }),
    world('b', 100, 0, { groupId: 'g' }),
    world('c', 0, 100),
    group('g'),
    link('ab', ['root', 'a'], ['root', 'b']),
    link('bc', ['root', 'b'], ['root', 'c'], { via: [{ x: 50, y: 50, handleIn: null, handleOut: null }] }),
    text('river', { type: 'link', linkId: 'bc', offset: 0.5, dy: 0 }),
  ]
  doc.maps.push(
    submap('inner', 'root', 'a', [world('a1', 0, 0, { submapId: 'deep' }), link('out', ['inner', 'a1'], ['root', 'c'])]),
    submap('deep', 'inner', 'a1', [world('d1', 0, 0)]),
  )
  return doc
}

const ids = (doc: ProjectDoc, mapId = 'root') => getMap(doc, mapId)?.elements.map((e) => e.id)

describe('deleteElements', () => {
  it('removes a world, its links, its submap tree and cross-map links into it, and the views of those maps', () => {
    const view = (id: string, mapId: string) => ({ id, name: id, mapId, center: { x: 0, y: 0 }, span: 100, caption: '' })
    const doc = { ...cosmos(), views: [view('v-root', 'root'), view('v-inner', 'inner')] }
    const next = produce(doc, (d) => deleteElements(d, ['a']))
    expect(ids(next)).toEqual(['b', 'c', 'g', 'bc', 'river'])
    expect(next.maps.map((m) => m.id)).toEqual(['root'])
    expect(next.views.map((v) => v.id)).toEqual(['v-root'])
  })

  it('removes a world and links pointing at it from a submap', () => {
    const next = produce(cosmos(), (d) => deleteElements(d, ['c']))
    expect(ids(next)).toEqual(['a', 'b', 'g', 'ab', 'river'])
    expect(ids(next, 'inner')).toEqual(['a1'])
  })

  it('clears membership when a group is deleted', () => {
    const next = produce(cosmos(), (d) => deleteElements(d, ['g']))
    const a = findElement(next, 'a')?.element
    expect(a?.kind === 'world' && a.groupId).toBe(null)
  })

  it('keeps text that followed a deleted link, at the link midpoint', () => {
    const next = produce(cosmos(), (d) => deleteElements(d, ['bc']))
    const river = findElement(next, 'river')?.element
    expect(river?.kind === 'text' && river.placement).toEqual({ type: 'point', x: 50, y: 50, rotation: 0 })
  })
})

describe('translateElements', () => {
  it('moves group members with the group, and link via points with the link', () => {
    const next = produce(cosmos(), (d) => translateElements(d, ['g', 'bc'], 10, -5))
    const at = (id: string) => {
      const e = findElement(next, id)?.element
      return e?.kind === 'world' ? e.center : null
    }
    expect(at('a')).toEqual({ x: 10, y: -5 })
    expect(at('b')).toEqual({ x: 110, y: -5 })
    expect(at('c')).toEqual({ x: 0, y: 100 })
    const bc = findElement(next, 'bc')?.element
    expect(bc?.kind === 'link' && bc.via[0]).toMatchObject({ x: 60, y: 45 })
  })

  it('moves an image by its center', () => {
    const doc = cosmos()
    doc.maps[0]!.elements.push(newImage('bg', { x: 5, y: 5 }, 'data:image/svg+xml;base64,', 40, 20))
    const id = doc.maps[0]!.elements.at(-1)!.id
    const next = produce(doc, (d) => translateElements(d, [id], 10, -5))
    const image = findElement(next, id)?.element
    expect(image?.kind === 'image' && image.center).toEqual({ x: 15, y: 0 })
  })
})

describe('pasteElements', () => {
  it('copies worlds with new ids, remaps links between them and drops dangling links', () => {
    const doc = cosmos()
    const originals = ['b', 'c', 'ab', 'bc'].map((id) => findElement(doc, id)!.element)
    let newIds: string[] = []
    const next = produce(doc, (d) => {
      newIds = pasteElements(d, 'root', originals, { x: 20, y: 20 })
    })
    expect(newIds).toHaveLength(3) // ab is dropped: a was not copied
    const [b2, c2, bc2] = newIds.map((id) => findElement(next, id)!.element)
    expect(b2?.kind === 'world' && b2.center).toEqual({ x: 120, y: 20 })
    expect(b2?.kind === 'world' && b2.groupId).toBe('g') // the original group lives in this map
    expect(bc2?.kind === 'link' && [bc2.source.worldId, bc2.target.worldId]).toEqual([b2!.id, c2!.id])
    expect(bc2?.kind === 'link' && bc2.via[0]).toMatchObject({ x: 70, y: 70 })
  })

  it('sets text pasted without its link down halfway along that link, shifted like the rest', () => {
    const doc = cosmos()
    const river = findElement(doc, 'river')!.element
    let pasted: string[] = []
    let next = produce(doc, (d) => {
      pasted = pasteElements(d, 'root', [river], { x: 20, y: 20 })
    })
    // bc runs from b (100, 0) to c (0, 100)
    expect(findElement(next, pasted[0]!)?.element).toMatchObject({ kind: 'text', placement: { type: 'point', x: 70, y: 70, rotation: 0 } })

    // along a link to another map: halfway along the course its map draws, from a1 out to the door at the frame's bottom
    const across = cosmos()
    const sign = text('sign', { type: 'link', linkId: 'out', offset: 0.5, dy: 0 })
    getMap(across, 'inner')!.elements.push(sign)
    next = produce(across, (d) => {
      pasted = pasteElements(d, 'inner', [sign], { x: 20, y: 20 })
    })
    const a1 = findElement(across, 'a1')!.element
    const halfway = (400 + (a1.kind === 'world' ? a1.radius : 0)) / 2
    expect(findElement(next, pasted[0]!)?.element).toMatchObject({ placement: { type: 'point', x: 20, y: halfway + 20, rotation: 0 } })
  })

  it('never copies a submap reference and falls back to an existing layer', () => {
    const doc = cosmos()
    const a = findElement(doc, 'a')!.element
    let newIds: string[] = []
    const next = produce(doc, (d) => {
      newIds = pasteElements(d, 'deep', [a], { x: 0, y: 0 })
    })
    const copy = findElement(next, newIds[0]!)!
    expect(copy.map.id).toBe('deep')
    expect(copy.element.kind === 'world' && copy.element.submapId).toBe(null)
    expect(copy.element.kind === 'world' && copy.element.groupId).toBe(null)
    expect(copy.element.layerId).toBe('fg')
  })

  it('moves members of a copied group once', () => {
    const doc = cosmos()
    const originals = ['a', 'b', 'g'].map((id) => findElement(doc, id)!.element)
    let newIds: string[] = []
    const next = produce(doc, (d) => {
      newIds = pasteElements(d, 'root', originals, { x: 5, y: 5 })
    })
    const a2 = findElement(next, newIds[0]!)!.element
    expect(a2.kind === 'world' && a2.center).toEqual({ x: 5, y: 5 })
    expect(a2.kind === 'world' && a2.groupId).toBe(newIds[2])
  })

  it('drops references to styles, metrics and requirements the document does not have', () => {
    // e.g. copied from another project, or before the style was deleted
    const doc = cosmos()
    doc.styles.world = [{ id: 'ws', name: 'ws', look: EMPTY_WORLD_LOOK }]
    doc.metrics = [{ id: 'm', name: 'm', unit: '', default: 1 }]
    doc.requirements = [{ id: 'r', name: 'r' }]
    const kept = world('x', 0, 0, { styleId: 'ws' })
    const gone = world('y', 50, 0, { styleId: 'ws-gone' })
    gone.label = { ...gone.label, textStyleId: 'ts-gone' }
    const way = link('xy', ['root', 'x'], ['root', 'y'], { styleId: 'ls-gone', costs: { m: 2, 'm-gone': 3 }, requires: ['r', 'r-gone'] })
    const halo = group('h', { worldStyleId: 'ws-gone' })
    halo.label = { ...halo.label, textStyleId: 'ts-gone' }
    const note = { ...text('t', { type: 'point', x: 0, y: 0, rotation: 0 }), styleId: 'ts-gone' }
    let newIds: string[] = []
    const next = produce(doc, (d) => {
      newIds = pasteElements(d, 'root', [kept, gone, way, halo, note], { x: 0, y: 0 })
    })
    const [x2, y2, xy2, h2, t2] = newIds.map((id) => findElement(next, id)!.element)
    expect(x2?.kind === 'world' && x2.styleId).toBe('ws')
    expect(y2?.kind === 'world' && [y2.styleId, y2.label.textStyleId]).toEqual([null, null])
    expect(xy2?.kind === 'link' && [xy2.styleId, xy2.costs, xy2.requires]).toEqual([null, { m: 2 }, ['r']])
    expect(h2?.kind === 'group' && [h2.worldStyleId, h2.label.textStyleId]).toEqual([null, null])
    expect(t2?.kind === 'text' && t2.styleId).toBe(null)
  })
})

describe('groupWorlds', () => {
  it('adds the group and moves the worlds into it', async () => {
    const { groupWorlds } = await import('./commands')
    const doc = cosmos()
    const next = produce(doc, (d) => groupWorlds(d, 'root', group('g2'), ['b', 'c']))
    const groupOf = (id: string) => {
      const e = findElement(next, id)?.element
      return e?.kind === 'world' ? e.groupId : undefined
    }
    expect([groupOf('a'), groupOf('b'), groupOf('c')]).toEqual(['g', 'g2', 'g2'])
    expect(ids(next)).toContain('g2')
  })
})
