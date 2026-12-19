/**
 * Routes between worlds over the whole project (every map), by weighted metrics.
 *
 * Each `forward` link is one edge, each `both` link two. A link is usable only if the
 * traveller holds every requirement it lists. Edge cost = Σ wₘ · cₘ / maxₘ, where cₘ is
 * the link's cost for metric m (its default when blank), maxₘ the largest cₘ over all
 * links (metrics whose max is 0 are skipped) and w the weights normalized to sum to 1.
 * Ties: fewer hops first, then the lexicographically smaller sequence of world ids, then of link ids
 * (which only decides between parallel links). Both orders survive extending a path, so Dijkstra stays exact.
 */
import type { Link, Metric, ProjectDoc } from './types'

export interface RouteStep {
  worldId: string
  mapId: string
  /** The link taken to arrive here; null for the start. */
  linkId: string | null
}

export interface Route {
  steps: RouteStep[]
  /** Sum of each metric along the route, in the metric's units. */
  totals: Record<string, number>
  cost: number
}

export interface RouteQuery {
  startId: string
  endId: string
  /** Raw weights per metric id (≥ 0); a missing metric weighs 1. All zero means equal weights. */
  weights: Readonly<Record<string, number>>
  /** Requirement ids the traveller holds. */
  held: readonly string[]
}

const EPS = 1e-9

export function normalizeWeights(metrics: readonly Metric[], raw: Readonly<Record<string, number>>): Record<string, number> {
  const values = metrics.map((m) => Math.max(0, raw[m.id] ?? 1))
  const sum = values.reduce((a, b) => a + b, 0)
  return Object.fromEntries(metrics.map((m, i) => [m.id, sum > 0 ? values[i]! / sum : 1 / metrics.length]))
}

export function linkCost(link: Link, metric: Metric): number {
  return link.costs[metric.id] ?? metric.default
}

interface Edge {
  to: string
  linkId: string
  cost: number
}

interface Label {
  cost: number
  hops: number
  /** Tie-break keys: the world ids along the path, then the link ids. */
  worlds: string[]
  links: string[]
  steps: RouteStep[]
}

function compareKeys(a: readonly string[], b: readonly string[]): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1
  return a.length - b.length
}

function better(a: Label, b: Label): boolean {
  if (Math.abs(a.cost - b.cost) > EPS) return a.cost < b.cost
  if (a.hops !== b.hops) return a.hops < b.hops
  return (compareKeys(a.worlds, b.worlds) || compareKeys(a.links, b.links)) < 0
}

export function findRoute(doc: ProjectDoc, query: RouteQuery): Route | null {
  const mapOf = new Map<string, string>()
  const links: Link[] = []
  for (const map of doc.maps) {
    for (const e of map.elements) {
      if (e.kind === 'world') mapOf.set(e.id, map.id)
      else if (e.kind === 'link') links.push(e)
    }
  }
  if (!mapOf.has(query.startId) || !mapOf.has(query.endId)) return null

  const weights = normalizeWeights(doc.metrics, query.weights)
  const max = new Map(doc.metrics.map((m) => [m.id, Math.max(0, ...links.map((l) => linkCost(l, m)))]))
  const held = new Set(query.held)
  const edges = new Map<string, Edge[]>()
  const addEdge = (from: string, edge: Edge) => {
    const list = edges.get(from)
    if (list) list.push(edge)
    else edges.set(from, [edge])
  }
  for (const link of links) {
    const from = link.source.worldId
    const to = link.target.worldId
    if (!mapOf.has(from) || !mapOf.has(to) || !link.requires.every((r) => held.has(r))) continue
    let cost = 0
    for (const m of doc.metrics) {
      const mMax = max.get(m.id)!
      if (mMax > 0) cost += (weights[m.id]! * linkCost(link, m)) / mMax
    }
    addEdge(from, { to, linkId: link.id, cost })
    if (link.direction === 'both') addEdge(to, { to: from, linkId: link.id, cost })
  }

  // Dijkstra with a linear scan: projects have at most a few thousand worlds
  const best = new Map<string, Label>()
  const settled = new Set<string>()
  best.set(query.startId, {
    cost: 0,
    hops: 0,
    worlds: [query.startId],
    links: [],
    steps: [{ worldId: query.startId, mapId: mapOf.get(query.startId)!, linkId: null }],
  })
  for (;;) {
    let current: [string, Label] | null = null
    for (const entry of best) if (!settled.has(entry[0]) && (!current || better(entry[1], current[1]))) current = entry
    if (!current) return null
    const [at, label] = current
    if (at === query.endId) return { steps: label.steps, cost: label.cost, totals: totals(doc.metrics, links, label.steps) }
    settled.add(at)
    for (const edge of edges.get(at) ?? []) {
      if (settled.has(edge.to)) continue
      const next: Label = {
        cost: label.cost + edge.cost,
        hops: label.hops + 1,
        worlds: [...label.worlds, edge.to],
        links: [...label.links, edge.linkId],
        steps: [...label.steps, { worldId: edge.to, mapId: mapOf.get(edge.to)!, linkId: edge.linkId }],
      }
      const known = best.get(edge.to)
      if (!known || better(next, known)) best.set(edge.to, next)
    }
  }
}

function totals(metrics: readonly Metric[], links: readonly Link[], steps: readonly RouteStep[]): Record<string, number> {
  const byId = new Map(links.map((l) => [l.id, l]))
  const out: Record<string, number> = Object.fromEntries(metrics.map((m) => [m.id, 0]))
  for (const step of steps) {
    const link = step.linkId ? byId.get(step.linkId) : undefined
    if (link) for (const m of metrics) out[m.id]! += linkCost(link, m)
  }
  return out
}
