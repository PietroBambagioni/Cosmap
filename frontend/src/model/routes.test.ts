import { describe, expect, it } from 'vitest'
import { findReach, findRoute, formatAmount, normalizeWeights, type ReachQuery, type RouteQuery } from './routes'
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

describe('findRoute through stops and around worlds', () => {
  // a - b - c in a line, and a slow way round through d
  const line = () =>
    graph([
      edge('ab', 'a', 'b', { direction: 'both', costs: { days: 1 } }),
      edge('bc', 'b', 'c', { direction: 'both', costs: { days: 1 } }),
      edge('ad', 'a', 'd', { direction: 'both', costs: { days: 3 } }),
      edge('dc', 'd', 'c', { direction: 'both', costs: { days: 3 } }),
    ])

  it('passes through the stops in order, leg after leg, and adds up the legs', () => {
    const route = findRoute(line(), q('a', 'c', { via: ['d'], weights: { days: 1 } }))!
    expect(route.steps.map((s) => s.worldId)).toEqual(['a', 'd', 'c'])
    expect(route.totals.days).toBe(6)
    // there and back: a world can come twice
    expect(path(line(), q('a', 'a', { via: ['c'], weights: { days: 1 } }))).toEqual(['a', 'b', 'c', 'b', 'a'])
    // a stop where the route already is adds nothing
    expect(path(line(), q('a', 'c', { via: ['a', 'c'] }))).toEqual(['a', 'b', 'c'])
  })

  it('has no route if a leg has none', () => {
    const doc = line()
    doc.maps[0]!.elements.push(world('lonely', 0, 500))
    expect(findRoute(doc, q('a', 'c', { via: ['lonely'] }))).toBeNull()
    expect(findRoute(doc, q('a', 'c', { via: ['nope'] }))).toBeNull()
  })

  it('goes round the worlds to avoid, but not round the start, the end or a stop', () => {
    expect(path(line(), q('a', 'c', { avoid: ['b'] }))).toEqual(['a', 'd', 'c'])
    expect(findRoute(line(), q('a', 'c', { avoid: ['b', 'd'] }))).toBeNull()
    expect(path(line(), q('a', 'c', { avoid: ['a', 'c'] }))).toEqual(['a', 'b', 'c'])
    expect(path(line(), q('a', 'c', { via: ['b'], avoid: ['b'] }))).toEqual(['a', 'b', 'c'])
  })
})

describe('findReach', () => {
  const r = (startId: string, budget: number, extra: Partial<ReachQuery> = {}): ReachQuery => ({ startId, metricId: 'days', budget, held: [], ...extra })
  const reached = (doc: ProjectDoc, query: ReachQuery) => findReach(doc, query).map((x) => [x.worldId, x.total])
  const doc = () =>
    graph([
      edge('ab', 'a', 'b', { costs: { days: 2, danger: 9 } }),
      edge('bc', 'b', 'c', { costs: { days: 2.5 } }),
      edge('ac', 'a', 'c', { costs: { days: 1 }, requires: ['key'] }),
      edge('ca', 'c', 'a', { costs: { days: 1 } }),
    ])

  it('lists every other world within the budget of the metric, nearest first, counting only that metric', () => {
    expect(reached(doc(), r('a', 4.5))).toEqual([['b', 2], ['c', 4.5]])
    expect(reached(doc(), r('a', 4))).toEqual([['b', 2]])
    expect(reached(doc(), r('a', 0))).toEqual([])
    // danger: ab costs 9, the rest the default 0
    expect(reached(doc(), r('a', 0, { metricId: 'danger' }))).toEqual([])
    expect(reached(doc(), r('a', 9, { metricId: 'danger' }))).toEqual([['b', 9], ['c', 9]])
  })

  it('uses only the links the traveller can take, and keeps off the worlds to avoid', () => {
    expect(reached(doc(), r('a', 4, { held: ['key'] }))).toEqual([['c', 1], ['b', 2]])
    expect(reached(doc(), r('a', 10, { avoid: ['b'] }))).toEqual([])
    expect(reached(doc(), r('a', 10, { avoid: ['a'] }))).toEqual([['b', 2], ['c', 4.5]])
  })

  it('crosses into submaps, and is empty for an unknown start or metric', () => {
    const d = graph([edge('l1', 'a', 'b', { costs: { days: 1 } })])
    d.maps.push(submap('sub', R, 'b', [world('s1', 0, 0), link('down', [R, 'b'], ['sub', 's1'])]))
    expect(findReach(d, r('a', 5))).toEqual([
      { worldId: 'b', mapId: R, total: 1 },
      { worldId: 's1', mapId: 'sub', total: 2 },
    ])
    expect(findReach(d, r('nope', 5))).toEqual([])
    expect(findReach(d, r('a', 5, { metricId: 'nope' }))).toEqual([])
  })
})

describe('formatAmount', () => {
  it('writes whole numbers as they are and the rest with at most two decimals', () => {
    expect([3, 2.5, 0.1 + 0.2, 1 / 3].map(formatAmount)).toEqual(['3', '2.5', '0.3', '0.33'])
  })
})
