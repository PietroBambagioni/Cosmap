import { useMemo } from 'react'
import { findReach, findRoute, type Reached, type Route } from '../model/routes'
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

/** The route for the current settings: undefined until both ends are set or while finding the reach, null if there is none. */
export function useRouteResult(): Route | null | undefined {
  const doc = useDoc()
  const route = useExplore((s) => s.route)
  const { find, startId, endId, via, avoid, weights, held } = route
  return useMemo(
    () => (routeFind(doc, find) === 'route' && startId && endId ? findRoute(doc, { startId, endId, via, avoid, weights, held }) : undefined),
    [doc, find, startId, endId, via, avoid, weights, held],
  )
}

export interface ReachResult {
  startId: string
  metric: Metric
  budget: number
  reached: Reached[]
}

/** The worlds within reach for the current settings: undefined until the start and the budget are set, or while finding a route. */
export function useReachResult(): ReachResult | undefined {
  const doc = useDoc()
  const route = useExplore((s) => s.route)
  const { find, startId, avoid, held, reachMetricId, budget } = route
  return useMemo(() => {
    const metric = reachMetric(doc, reachMetricId)
    if (routeFind(doc, find) !== 'reach' || !startId || !metric || budget === null) return undefined
    return { startId, metric, budget, reached: findReach(doc, { startId, metricId: metric.id, budget, avoid, held }) }
  }, [doc, find, startId, avoid, held, reachMetricId, budget])
}
