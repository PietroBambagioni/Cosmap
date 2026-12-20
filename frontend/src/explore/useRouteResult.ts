import { useMemo } from 'react'
import { metricScale, type MetricScale } from '../model/metricScale'
import { explainNoRoute, findReach, findRoute, sameRouteGraph, type NoRoute, type Reached, type Route } from '../model/routes'
import type { Metric, ProjectDoc } from '../model/types'
import { useDoc } from '../store/document'
import { useExplore, type RouteFind } from '../store/explore'

/** What the Route tab finds: the reach needs a metric to measure it in. */
export function routeFind(doc: ProjectDoc, find: RouteFind): RouteFind {
  return find === 'reach' && doc.metrics.length > 0 ? 'reach' : 'route'
}

/** The metric the reach is measured in: the one chosen while it exists, else the first. */
export function reachMetric(doc: ProjectDoc, metricId: string | null): Metric | undefined {
  return doc.metrics.find((m) => m.id === metricId) ?? doc.metrics[0]
}

let routeDocs: { doc: ProjectDoc; routeDoc: ProjectDoc } | null = null

/**
 * The document routes are found in: the earliest version with the same ways as the current one (see sameRouteGraph),
 * so that an edit that leaves them alone, such as each step of a drag, finds the same routes without searching again.
 */
function routeDocOf(doc: ProjectDoc): ProjectDoc {
  if (routeDocs?.doc !== doc) routeDocs = { doc, routeDoc: routeDocs && sameRouteGraph(routeDocs.routeDoc, doc) ? routeDocs.routeDoc : doc }
  return routeDocs.routeDoc
}

/** `fn` remembering its last answer: the canvas, the minimap and the panel ask in turn with the same arguments and share one search. */
function lastAnswer<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let last: { args: A; answer: R } | null = null
  return (...args) => {
    const prev = last
    if (prev && args.every((a, i) => Object.is(a, prev.args[i]))) return prev.answer
    const answer = fn(...args)
    last = { args, answer }
    return answer
  }
}

const routeOf = lastAnswer(
  (doc: ProjectDoc, find: RouteFind, startId: string | null, endId: string | null, via: string[], avoid: string[], weights: Record<string, number>, held: string[]) =>
    routeFind(doc, find) === 'route' && startId && endId ? findRoute(doc, { startId, endId, via, avoid, weights, held }) : undefined,
)

/** The route for the current settings: undefined until both ends are set or while finding the reach, null if there is none. */
export function useRouteResult(): Route | null | undefined {
  const doc = routeDocOf(useDoc())
  const { find, startId, endId, via, avoid, weights, held } = useExplore((s) => s.route)
  return routeOf(doc, find, startId, endId, via, avoid, weights, held)
}

/** Why there is no route for the current settings; null while there is one or none is asked for. */
export function useNoRoute(): NoRoute | null {
  const doc = routeDocOf(useDoc())
  const route = useRouteResult()
  const { startId, endId, via, avoid, weights, held } = useExplore((s) => s.route)
  return useMemo(
    () => (route === null && startId && endId ? explainNoRoute(doc, { startId, endId, via, avoid, weights, held }) : null),
    [doc, route, startId, endId, via, avoid, weights, held],
  )
}

export interface ReachResult {
  startId: string
  metric: Metric
  budget: number
  reached: Reached[]
}

const reachOf = lastAnswer(
  (doc: ProjectDoc, find: RouteFind, startId: string | null, avoid: string[], held: string[], reachMetricId: string | null, budget: number | null): ReachResult | undefined => {
    const metric = reachMetric(doc, reachMetricId)
    if (routeFind(doc, find) !== 'reach' || !startId || !metric || budget === null) return undefined
    return { startId, metric, budget, reached: findReach(doc, { startId, metricId: metric.id, budget, avoid, held }) }
  },
)

/** The worlds within reach for the current settings: undefined until the start and the budget are set, or while finding a route. */
export function useReachResult(): ReachResult | undefined {
  const doc = routeDocOf(useDoc())
  const { find, startId, avoid, held, reachMetricId, budget } = useExplore((s) => s.route)
  return reachOf(doc, find, startId, avoid, held, reachMetricId, budget)
}

export interface MetricView extends MetricScale {
  /** Requirements the traveller holds: a link that needs another is closed to them. */
  held: readonly string[]
}

/** The metric the links are colored by, with its scale; undefined when they keep their own looks. */
export function useMetricView(): MetricView | undefined {
  const doc = useDoc()
  const metricId = useExplore((s) => s.linkMetricId)
  const held = useExplore((s) => s.route.held)
  return useMemo(() => {
    const metric = doc.metrics.find((m) => m.id === metricId)
    return metric ? { ...metricScale(doc, metric), held } : undefined
  }, [doc, metricId, held])
}
