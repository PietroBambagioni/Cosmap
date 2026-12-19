import { describe, expect, it } from 'vitest'
import { findRoute, normalizeWeights, type RouteQuery } from './routes'
import { link, submap, testDoc, world } from './testDoc'
import type { Link, ProjectDoc } from './types'

const R = 'root'
const days = { id: 'days', name: 'Days', unit: 'd', default: 1 }
const danger = { id: 'danger', name: 'Danger', unit: 'pts', default: 0 }

function graph(links: Link[], extra: Partial<ProjectDoc> = {}): ProjectDoc {
  const doc = testDoc()
  doc.metrics = [days, danger]
  doc.requirements = [{ id: 'key', name: 'Key' }]
  const ids = new Set(links.flatMap((l) => [l.source.worldId, l.target.worldId]).filter((id) => !id.startsWith('s')))
  doc.maps[0]!.elements = [...[...ids].map((id, i) => world(id, i * 100, 0)), ...links]
  return { ...doc, ...extra }
}

const q = (startId: string, endId: string, extra: Partial<RouteQuery> = {}): RouteQuery => ({ startId, endId, weights: {}, held: [], ...extra })
const path = (doc: ProjectDoc, query: RouteQuery) => findRoute(doc, query)?.steps.map((s) => s.worldId) ?? null
const edge = (id: string, a: string, b: string, extra: Partial<Link> = {}) => link(id, [R, a], [R, b], extra)

describe('findRoute', () => {
  it('follows link direction', () => {
    const doc = graph([edge('l1', 'a', 'b'), edge('l2', 'b', 'c', { direction: 'both' })])
    expect(path(doc, q('a', 'c'))).toEqual(['a', 'b', 'c'])
    expect(path(doc, q('c', 'b'))).toEqual(['c', 'b'])
    expect(path(doc, q('c', 'a'))).toBeNull()
  })

  it('drops links whose requirements are not held', () => {
    const doc = graph([
      edge('short', 'a', 'z', { requires: ['key'], costs: { days: 1 } }),
      edge('l1', 'a', 'b', { costs: { days: 5 } }),
      edge('l2', 'b', 'z', { costs: { days: 5 } }),
    ])
    expect(path(doc, q('a', 'z'))).toEqual(['a', 'b', 'z'])
    expect(path(doc, q('a', 'z', { held: ['key'] }))).toEqual(['a', 'z'])
  })

  it('weighs metrics after normalizing each by its max', () => {
    // fast and dangerous vs slow and safe
    const doc = graph([
      edge('fast', 'a', 'b', { costs: { days: 1, danger: 10 } }),
      edge('safe1', 'a', 'c', { costs: { days: 5, danger: 0 } }),
      edge('safe2', 'c', 'b', { costs: { days: 5, danger: 0 } }),
    ])
    expect(path(doc, q('a', 'b', { weights: { days: 1, danger: 0 } }))).toEqual(['a', 'b'])
    expect(path(doc, q('a', 'b', { weights: { days: 0, danger: 1 } }))).toEqual(['a', 'c', 'b'])
    expect(findRoute(doc, q('a', 'b', { weights: { days: 1, danger: 0 } }))?.totals).toEqual({ days: 1, danger: 10 })
  })

  it('normalizes weights, treating all-zero as equal', () => {
    expect(normalizeWeights([days, danger], { days: 2, danger: 2 })).toEqual({ days: 0.5, danger: 0.5 })
    expect(normalizeWeights([days, danger], { days: 0, danger: 0 })).toEqual({ days: 0.5, danger: 0.5 })
    expect(normalizeWeights([days, danger], { days: 3 })).toEqual({ days: 0.75, danger: 0.25 })
  })

  it('uses the metric default for a blank cost and skips metrics that are 0 everywhere', () => {
    // danger defaults to 0 and nobody sets it: max 0, skipped rather than dividing by zero
    const doc = graph([edge('blank', 'a', 'b'), edge('l1', 'a', 'c', { costs: { days: 0.2 } }), edge('l2', 'c', 'b', { costs: { days: 0.2 } })])
    const route = findRoute(doc, q('a', 'b', { weights: { days: 1, danger: 1 } }))!
    expect(route.steps.map((s) => s.worldId)).toEqual(['a', 'c', 'b']) // 0.4 days beats the default 1 day
    expect(route.totals.days).toBeCloseTo(0.4)
    expect(Number.isFinite(route.cost)).toBe(true)
  })

  it('crosses into submaps', () => {
    const doc = graph([edge('l1', 'a', 'b')])
    ;(doc.maps[0]!.elements.find((e) => e.id === 'b') as { submapId: string | null }).submapId = 'sub'
    doc.maps.push(submap('sub', R, 'b', [world('s1', 0, 0), world('s2', 100, 0), link('down', [R, 'b'], ['sub', 's1']), link('in', ['sub', 's1'], ['sub', 's2'])]))
    const route = findRoute(doc, q('a', 's2'))!
    expect(route.steps).toEqual([
      { worldId: 'a', mapId: R, linkId: null },
      { worldId: 'b', mapId: R, linkId: 'l1' },
      { worldId: 's1', mapId: 'sub', linkId: 'down' },
      { worldId: 's2', mapId: 'sub', linkId: 'in' },
    ])
  })

  it('returns null when unreachable or unknown, and a single step from a world to itself', () => {
    const doc = graph([edge('l1', 'a', 'b')])
    doc.maps[0]!.elements.push(world('lonely', 0, 500))
    expect(findRoute(doc, q('a', 'lonely'))).toBeNull()
    expect(findRoute(doc, q('a', 'nope'))).toBeNull()
    expect(findRoute(doc, q('a', 'a'))).toMatchObject({ steps: [{ worldId: 'a' }], cost: 0, totals: { days: 0, danger: 0 } })
  })

  it('breaks ties by hops, then by ids', () => {
    const hops = graph([
      edge('direct', 'a', 'z', { costs: { days: 2 } }),
      edge('l1', 'a', 'b', { costs: { days: 1 } }),
      edge('l2', 'b', 'z', { costs: { days: 1 } }),
    ])
    expect(path(hops, q('a', 'z', { weights: { days: 1 } }))).toEqual(['a', 'z'])

    const ids = graph([edge('l1', 'a', 'c'), edge('l2', 'c', 'z'), edge('l3', 'a', 'b'), edge('l4', 'b', 'z')])
    expect(path(ids, q('a', 'z'))).toEqual(['a', 'b', 'z'])
    // between parallel links, the smaller link id
    const parallel = graph([edge('l9', 'a', 'b'), edge('l5', 'a', 'b')])
    expect(findRoute(parallel, q('a', 'b'))?.steps[1]?.linkId).toBe('l5')
  })
})
