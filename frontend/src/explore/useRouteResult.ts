import { useMemo } from 'react'
import { findRoute, type Route } from '../model/routes'
import { useDoc } from '../store/document'
import { useExplore } from '../store/explore'

/** The route for the current settings: undefined until both ends are set, null if there is none. */
export function useRouteResult(): Route | null | undefined {
  const doc = useDoc()
  const route = useExplore((s) => s.route)
  const { startId, endId, weights, held } = route
  return useMemo(
    () => (startId && endId ? findRoute(doc, { startId, endId, weights, held }) : undefined),
    [doc, startId, endId, weights, held],
  )
}
