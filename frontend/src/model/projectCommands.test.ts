import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { addMetric, addView, deleteMetric, deleteRequirement, ensureSubmap, moveView, removeSubmap } from './projectCommands'
import { link, submap, testDoc, world } from './testDoc'
import type { Link, ProjectDoc } from './types'

function doc(): ProjectDoc {
  const d = testDoc()
  d.metrics = [{ id: 'days', name: 'Days', unit: 'd', default: 1 }]
  d.requirements = [{ id: 'key', name: 'Key' }]
  d.maps[0]!.elements = [
    world('a', 0, 0),
    world('b', 100, 0, { submapId: 'sub' }),
    link('l1', ['root', 'a'], ['root', 'b'], { costs: { days: 3 }, requires: ['key'] }),
    link('down', ['root', 'a'], ['sub', 's1']),
  ]
  d.maps.push(submap('sub', 'root', 'b', [world('s1', 0, 0, { submapId: 'deep' })]))
  d.maps.push(submap('deep', 'sub', 's1', [world('d1', 0, 0)]))
  return d
}

const linkOf = (d: ProjectDoc, id: string) => d.maps.flatMap((m) => m.elements).find((e) => e.id === id) as Link | undefined

describe('project commands', () => {
  it('deleting a metric or requirement clears it from links', () => {
    const next = produce(doc(), (d) => {
      deleteMetric(d, 'days')
      deleteRequirement(d, 'key')
    })
    expect(next.metrics).toEqual([])
    expect(linkOf(next, 'l1')).toMatchObject({ costs: {}, requires: [] })
  })

  it('adds metrics with unique ids', () => {
    let ids: string[] = []
    produce(doc(), (d) => {
      ids = [addMetric(d), addMetric(d)]
    })
    expect(new Set(ids).size).toBe(2)
  })

  it('creates a submap once, pointing back at its element', () => {
    let first: string | null = null
    let second: string | null = null
    const next = produce(doc(), (d) => {
      first = ensureSubmap(d, 'root', 'a')
      second = ensureSubmap(d, 'root', 'a')
    })
    expect(first).toBe(second)
    expect(next.maps.find((m) => m.id === first)?.parent).toEqual({ mapId: 'root', elementId: 'a', frame: { center: { x: 0, y: 0 }, radius: 400 } })
    expect(produce(doc(), (d) => void ensureSubmap(d, 'root', 'l1'))).toEqual(doc())
  })

  it('keeps views in the order of the tour, and moves them along it', () => {
    let next = testDoc()
    const ids: string[] = []
    for (const x of [0, 100, 200]) next = produce(next, (d) => void ids.push(addView(d, 'root', { center: { x, y: 0 }, width: 600 })))
    expect(next.views.map((v) => v.name)).toEqual(['View 1', 'View 2', 'View 3'])
    expect(next.views[1]).toMatchObject({ mapId: 'root', center: { x: 100, y: 0 }, span: 300, caption: '' })
    next = produce(next, (d) => moveView(d, ids[2]!, -1))
    expect(next.views.map((v) => v.id)).toEqual([ids[0], ids[2], ids[1]])
    // the first can go no earlier
    expect(produce(next, (d) => moveView(d, ids[0]!, -1))).toBe(next)
  })

  it('removes a submap tree, the links and the views into it, keeping the element', () => {
    const view = (id: string, mapId: string) => ({ id, name: id, mapId, center: { x: 0, y: 0 }, span: 100, caption: '' })
    const next = produce({ ...doc(), views: [view('v-root', 'root'), view('v-sub', doc().maps[1]!.id)] }, (d) => removeSubmap(d, 'b'))
    expect(next.maps.map((m) => m.id)).toEqual(['root'])
    expect(next.views.map((v) => v.id)).toEqual(['v-root'])
    expect(linkOf(next, 'down')).toBeUndefined()
    expect(linkOf(next, 'l1')).toBeDefined()
    expect(next.maps[0]!.elements.find((e) => e.id === 'b')).toMatchObject({ submapId: null })
  })
})
