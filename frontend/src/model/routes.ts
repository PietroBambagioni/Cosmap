/**
 * Routes between worlds over the whole project (every map), by weighted metrics.
 *
 * Each `forward` link is one edge, each `both` link two. A link is usable only if the
 * traveller holds every requirement it lists. Edge cost = Σ wₘ · cₘ / maxₘ, where cₘ is
 * the link's cost for metric m (its default when blank), maxₘ the largest cₘ over all
 * links (metrics whose max is 0 are skipped) and w the weights normalized to sum to 1.
 * Ties: fewer hops first, then the lexicographically smaller sequence of world ids, then of link ids
 * (which only decides between parallel links). Both orders survive extending a path, so Dijkstra stays exact.
 *
 * A route can be asked to pass through stops, in order: it is then the best route of each leg, one after the other.
 * Worlds to avoid are left out of the graph, except the start, the end and the stops.
 * The reach of a world is every world the traveller can get to spending at most so much of one metric.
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
  /** Worlds to pass through on the way, in order. */
  via?: readonly string[]
  /** Worlds not to pass through. */
  avoid?: readonly string[]
  /** Raw weights per metric id (≥ 0); a missing metric weighs 1. All zero means equal weights. */
  weights: Readonly<Record<string, number>>
  /** Requirement ids the traveller holds. */
  held: readonly string[]
}

export interface ReachQuery {
  startId: string
  metricId: string
  /** The most of the metric the traveller can spend. */
  budget: number
  avoid?: readonly string[]
  held: readonly string[]
}

export interface Reached {
  worldId: string
  mapId: string
  /** The least of the metric spent getting there, in its units. */
  total: number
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

interface Graph {
  /** The map each world is on. */
  mapOf: Map<string, string>
  links: Link[]
}

function graphOf(doc: ProjectDoc): Graph {
  const mapOf = new Map<string, string>()
  const links: Link[] = []
  for (const map of doc.maps) {
    for (const e of map.elements) {
      if (e.kind === 'world') mapOf.set(e.id, map.id)
      else if (e.kind === 'link') links.push(e)
    }
  }
  return { mapOf, links }
}

/** The usable links as edges: every requirement held, both ends known and neither blocked. */
function edgesOf({ mapOf, links }: Graph, held: ReadonlySet<string>, blocked: ReadonlySet<string>, cost: (link: Link) => number): Map<string, Edge[]> {
  const edges = new Map<string, Edge[]>()
  const addEdge = (from: string, edge: Edge) => {
    const list = edges.get(from)
    if (list) list.push(edge)
    else edges.set(from, [edge])
  }
  for (const link of links) {
    const from = link.source.worldId
    const to = link.target.worldId
    if (!mapOf.has(from) || !mapOf.has(to) || blocked.has(from) || blocked.has(to) || !link.requires.every((r) => held.has(r))) continue
    const c = cost(link)
    addEdge(from, { to, linkId: link.id, cost: c })
    if (link.direction === 'both') addEdge(to, { to: from, linkId: link.id, cost: c })
  }
  return edges
}

/** The worlds to avoid, but for those the traveller has to be at. */
function blockedWorlds(avoid: readonly string[] | undefined, allowed: readonly string[]): Set<string> {
  return new Set((avoid ?? []).filter((id) => !allowed.includes(id)))
}

/** Dijkstra with a linear scan (projects have at most a few thousand worlds): each world as it is settled, best first. */
function* settle(edges: ReadonlyMap<string, Edge[]>, mapOf: ReadonlyMap<string, string>, start: string): Generator<[string, Label]> {
  const best = new Map<string, Label>()
  const settled = new Set<string>()
  best.set(start, { cost: 0, hops: 0, worlds: [start], links: [], steps: [{ worldId: start, mapId: mapOf.get(start)!, linkId: null }] })
  for (;;) {
    let current: [string, Label] | null = null
    for (const entry of best) if (!settled.has(entry[0]) && (!current || better(entry[1], current[1]))) current = entry
    if (!current) return
    const [at, label] = current
    settled.add(at)
    yield current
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

export function findRoute(doc: ProjectDoc, query: RouteQuery): Route | null {
  const graph = graphOf(doc)
  const stops = [query.startId, ...(query.via ?? []), query.endId]
  if (!stops.every((id) => graph.mapOf.has(id))) return null

  const weights = normalizeWeights(doc.metrics, query.weights)
  const max = new Map(doc.metrics.map((m) => [m.id, Math.max(0, ...graph.links.map((l) => linkCost(l, m)))]))
  const cost = (link: Link) => {
    let c = 0
    for (const m of doc.metrics) {
      const mMax = max.get(m.id)!
      if (mMax > 0) c += (weights[m.id]! * linkCost(link, m)) / mMax
    }
    return c
  }
  const edges = edgesOf(graph, new Set(query.held), blockedWorlds(query.avoid, stops), cost)

  const steps: RouteStep[] = [{ worldId: query.startId, mapId: graph.mapOf.get(query.startId)!, linkId: null }]
  let total = 0
  for (let i = 1; i < stops.length; i++) {
    let leg: Label | null = null
    for (const [at, label] of settle(edges, graph.mapOf, stops[i - 1]!)) {
      if (at === stops[i]) {
        leg = label
        break
      }
    }
    if (!leg) return null
    steps.push(...leg.steps.slice(1))
    total += leg.cost
  }
  return { steps, cost: total, totals: totals(doc.metrics, graph.links, steps) }
}

/** Every other world reachable from the start within the budget of one metric, nearest first. */
export function findReach(doc: ProjectDoc, query: ReachQuery): Reached[] {
  const graph = graphOf(doc)
  const metric = doc.metrics.find((m) => m.id === query.metricId)
  if (!metric || !graph.mapOf.has(query.startId)) return []
  const edges = edgesOf(graph, new Set(query.held), blockedWorlds(query.avoid, [query.startId]), (link) => linkCost(link, metric))
  const out: Reached[] = []
  for (const [worldId, label] of settle(edges, graph.mapOf, query.startId)) {
    if (label.cost > query.budget + EPS) break
    if (worldId !== query.startId) out.push({ worldId, mapId: graph.mapOf.get(worldId)!, total: label.cost })
  }
  return out
}

/** What to give up to open a way: any one of `ids`, or with `all`, only all of them together. */
export interface Blockers {
  ids: string[]
  all: boolean
}

/** Why a query has no route: the first leg without one, and what closes it. */
export interface NoRoute {
  /** The leg with no way through: from the start or a stop to the next stop or the end. */
  from: string
  to: string
  /** Requirements the traveller lacks that close every way; null if holding them wouldn't open one. */
  needs: Blockers | null
  /** Avoided worlds that close every way; null if going through them wouldn't open one. */
  avoided: Blockers | null
}

/**
 * Why `findRoute` finds no route for the query, found by searching its first failing leg again with constraints lifted:
 * the requirements first, then the worlds to avoid, then both. Neither needs nor avoided set means no links lead from
 * one end of the leg to the other at all. Null if there is a route, or if a world in the query is unknown.
 */
export function explainNoRoute(doc: ProjectDoc, query: RouteQuery): NoRoute | null {
  const { mapOf, links } = graphOf(doc)
  const stops = [query.startId, ...(query.via ?? []), query.endId]
  if (!stops.every((id) => mapOf.has(id))) return null
  const avoid = (query.avoid ?? []).filter((id) => !stops.includes(id))
  const held = query.held
  const missing = doc.requirements.map((r) => r.id).filter((id) => !held.includes(id))
  const allHeld = [...held, ...missing]
  const without = (ids: readonly string[], lifted: readonly string[]) => ids.filter((id) => !lifted.includes(id))
  const linkById = new Map(links.map((l) => [l.id, l]))
  // the requirements a route takes that the traveller lacks, and the avoided worlds it goes through
  const lacked = (route: Route) => missing.filter((r) => route.steps.some((s) => s.linkId && linkById.get(s.linkId)?.requires.includes(r)))
  const crossed = (route: Route) => avoid.filter((id) => route.steps.some((s) => s.worldId === id))

  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]!
    const to = stops[i]!
    const leg = (h: readonly string[], a: readonly string[]) => findRoute(doc, { startId: from, endId: to, weights: query.weights, held: h, avoid: a })
    if (leg(held, avoid)) continue
    const needs = blockers(missing, (ids) => leg([...held, ...ids], avoid), lacked)
    if (needs) return { from, to, needs, avoided: null }
    const avoided = blockers(avoid, (ids) => leg(held, without(avoid, ids)), crossed)
    if (avoided) return { from, to, needs: null, avoided }
    if (!leg(allHeld, [])) return { from, to, needs: null, avoided: null }
    return {
      from,
      to,
      needs: blockers(missing, (ids) => leg([...held, ...ids], []), lacked),
      avoided: blockers(avoid, (ids) => leg(allHeld, without(avoid, ids)), crossed),
    }
  }
  return null
}

/** The fewest constraints to lift for a way to open: every one that does it alone, else those the way found with all lifted uses. */
function blockers(candidates: readonly string[], opensWith: (lifted: readonly string[]) => Route | null, used: (route: Route) => string[]): Blockers | null {
  const route = opensWith(candidates)
  if (!route) return null
  const alone = candidates.length === 1 ? [...candidates] : candidates.filter((id) => opensWith([id]))
  return alone.length > 0 ? { ids: alone, all: false } : { ids: used(route), all: true }
}

/**
 * Whether two versions of a project have the same routes and reaches: the same metrics and requirements, the same worlds
 * on the same maps, and the same links between them with the same direction, requirements and costs. An edit that only
 * moves or restyles things (dragging a world, bending a link) leaves them the same. Compares by reference below the
 * elements, as immer keeps what an edit leaves alone.
 */
export function sameRouteGraph(a: ProjectDoc, b: ProjectDoc): boolean {
  if (a === b) return true
  if (a.metrics !== b.metrics || a.requirements !== b.requirements) return false
  const x = graphKey(a)
  const y = graphKey(b)
  return x.length === y.length && x.every((v, i) => v === y[i])
}

/** What routes go by, flat: each world's id and map, each link's id, ends, direction, requirements and costs. */
function graphKey(doc: ProjectDoc): unknown[] {
  const key: unknown[] = []
  for (const map of doc.maps) {
    for (const e of map.elements) {
      if (e.kind === 'world') key.push(e.id, map.id)
      else if (e.kind === 'link') key.push(e.id, e.source.worldId, e.target.worldId, e.direction, e.requires, e.costs)
    }
  }
  return key
}

/** A metric amount as the explore mode writes it: at most two decimals, none if whole. */
export function formatAmount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '')
}

/** An amount with its unit, which is written plural: made singular for exactly 1 ("1 day", "2 days", "1 pt"). */
export function formatQuantity(n: number, unit: string): string {
  const amount = formatAmount(n)
  if (!unit) return amount
  // "days" and "pts" lose their s; "ms", "gold" and "mass" stay as they are
  const singular = amount === '1' && unit.length > 2 && unit.endsWith('s') && !unit.endsWith('ss')
  return `${amount} ${singular ? unit.slice(0, -1) : unit}`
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
