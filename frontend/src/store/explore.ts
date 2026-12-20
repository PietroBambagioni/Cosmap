import { create } from 'zustand'

export type RouteEnd = 'start' | 'end'
/** What a world clicked on the map becomes. */
export type RoutePick = RouteEnd | 'via' | 'avoid'
/** A route between two worlds, or every world within reach of one. */
export type RouteFind = 'route' | 'reach'

interface RouteSettings {
  find: RouteFind
  startId: string | null
  endId: string | null
  /** Stops on the way, in order. */
  via: string[]
  /** Worlds not to pass through. */
  avoid: string[]
  /** Raw slider values per metric id; missing means 1. */
  weights: Record<string, number>
  held: string[]
  /** The metric the reach is measured in; null means the first. */
  reachMetricId: string | null
  /** How much of it the traveller can spend; null until set. */
  budget: number | null
  /** Waiting for a click on a world to set this. */
  picking: RoutePick | null
}

export type ExploreTab = 'Lore' | 'Route' | 'Tour'

interface ExploreState {
  tab: ExploreTab
  /** The element whose lore card is open. */
  loreId: string | null
  route: RouteSettings
  /** The metric the map's links are colored by; null for their own looks. */
  linkMetricId: string | null
  /** The view of the tour being shown, by its place in the tour; null when no tour is on. */
  tourAt: number | null
  /** Whether the map's motion plays: it starts paused for a reader who asked for less motion. */
  playing: boolean
  setTab: (tab: ExploreTab) => void
  /** Opening a lore card brings its tab forward. */
  setLore: (id: string | null) => void
  setFind: (find: RouteFind) => void
  setRouteEnd: (end: RouteEnd, worldId: string | null) => void
  swapRouteEnds: () => void
  setPicking: (pick: RoutePick | null) => void
  /** A world clicked while picking: it goes where the picking said. */
  pickWorld: (worldId: string) => void
  addVia: (worldId: string) => void
  setVia: (index: number, worldId: string) => void
  removeVia: (index: number) => void
  setAvoided: (worldId: string, avoided: boolean) => void
  setWeight: (metricId: string, value: number) => void
  setHeld: (requirementId: string, held: boolean) => void
  setReachMetric: (metricId: string) => void
  setBudget: (budget: number | null) => void
  setLinkMetric: (metricId: string | null) => void
  setTourAt: (at: number | null) => void
  setPlaying: (playing: boolean) => void
  reset: () => void
}

const EMPTY_ROUTE: RouteSettings = {
  find: 'route',
  startId: null,
  endId: null,
  via: [],
  avoid: [],
  weights: {},
  held: [],
  reachMetricId: null,
  budget: null,
  picking: null,
}

const toggled = (list: string[], id: string, on: boolean) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id))

export const useExplore = create<ExploreState>()((set, get) => ({
  tab: 'Lore',
  loreId: null,
  route: EMPTY_ROUTE,
  linkMetricId: null,
  tourAt: null,
  playing: !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches),
  setTab: (tab) => set({ tab }),
  setLore: (loreId) => set(loreId ? { loreId, tab: 'Lore' } : { loreId }),
  setFind: (find) => set((s) => ({ route: { ...s.route, find, picking: null } })),
  setRouteEnd: (end, worldId) => set((s) => ({ route: { ...s.route, [end === 'start' ? 'startId' : 'endId']: worldId, picking: null } })),
  swapRouteEnds: () => set((s) => ({ route: { ...s.route, startId: s.route.endId, endId: s.route.startId, via: [...s.route.via].reverse() } })),
  setPicking: (picking) => set((s) => ({ route: { ...s.route, picking } })),
  pickWorld: (worldId) => {
    const { route, setRouteEnd, addVia, setAvoided } = get()
    if (route.picking === 'start' || route.picking === 'end') setRouteEnd(route.picking, worldId)
    else if (route.picking === 'via') addVia(worldId)
    else if (route.picking === 'avoid') setAvoided(worldId, true)
  },
  addVia: (worldId) => set((s) => ({ route: { ...s.route, via: [...s.route.via, worldId], picking: null } })),
  setVia: (index, worldId) => set((s) => ({ route: { ...s.route, via: s.route.via.map((id, i) => (i === index ? worldId : id)) } })),
  removeVia: (index) => set((s) => ({ route: { ...s.route, via: s.route.via.filter((_, i) => i !== index) } })),
  setAvoided: (worldId, avoided) => set((s) => ({ route: { ...s.route, avoid: toggled(s.route.avoid, worldId, avoided), picking: null } })),
  setWeight: (metricId, value) => set((s) => ({ route: { ...s.route, weights: { ...s.route.weights, [metricId]: value } } })),
  setHeld: (id, held) => set((s) => ({ route: { ...s.route, held: toggled(s.route.held, id, held) } })),
  setReachMetric: (reachMetricId) => set((s) => ({ route: { ...s.route, reachMetricId } })),
  setBudget: (budget) => set((s) => ({ route: { ...s.route, budget } })),
  setLinkMetric: (linkMetricId) => set({ linkMetricId }),
  setTourAt: (tourAt) => set({ tourAt }),
  setPlaying: (playing) => set({ playing }),
  reset: () => set({ tab: 'Lore', loreId: null, route: EMPTY_ROUTE, linkMetricId: null, tourAt: null }),
}))
