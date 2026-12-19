import { create } from 'zustand'

export type RouteEnd = 'start' | 'end'

interface RouteSettings {
  startId: string | null
  endId: string | null
  /** Raw slider values per metric id; missing means 1. */
  weights: Record<string, number>
  held: string[]
  /** Waiting for a click on a world to set this end. */
  picking: RouteEnd | null
}

export type ExploreTab = 'Lore' | 'Route'

interface ExploreState {
  tab: ExploreTab
  /** The element whose lore card is open. */
  loreId: string | null
  route: RouteSettings
  setTab: (tab: ExploreTab) => void
  /** Opening a lore card brings its tab forward. */
  setLore: (id: string | null) => void
  setRouteEnd: (end: RouteEnd, worldId: string | null) => void
  swapRouteEnds: () => void
  setPicking: (end: RouteEnd | null) => void
  setWeight: (metricId: string, value: number) => void
  setHeld: (requirementId: string, held: boolean) => void
  reset: () => void
}

const EMPTY_ROUTE: RouteSettings = { startId: null, endId: null, weights: {}, held: [], picking: null }

export const useExplore = create<ExploreState>()((set) => ({
  tab: 'Lore',
  loreId: null,
  route: EMPTY_ROUTE,
  setTab: (tab) => set({ tab }),
  setLore: (loreId) => set(loreId ? { loreId, tab: 'Lore' } : { loreId }),
  setRouteEnd: (end, worldId) => set((s) => ({ route: { ...s.route, [end === 'start' ? 'startId' : 'endId']: worldId, picking: null } })),
  swapRouteEnds: () => set((s) => ({ route: { ...s.route, startId: s.route.endId, endId: s.route.startId } })),
  setPicking: (picking) => set((s) => ({ route: { ...s.route, picking } })),
  setWeight: (metricId, value) => set((s) => ({ route: { ...s.route, weights: { ...s.route.weights, [metricId]: value } } })),
  setHeld: (id, held) =>
    set((s) => ({ route: { ...s.route, held: held ? [...new Set([...s.route.held, id])] : s.route.held.filter((r) => r !== id) } })),
  reset: () => set({ tab: 'Lore', loreId: null, route: EMPTY_ROUTE }),
}))
