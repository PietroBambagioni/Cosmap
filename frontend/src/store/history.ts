import { applyPatches, enablePatches, produceWithPatches, type Draft, type Objectish, type Patch } from 'immer'

enablePatches()

/**
 * One undoable change. Consecutive changes made within the same gesture
 * (e.g. every pointer move of one drag) merge into a single entry.
 */
export interface HistoryEntry {
  patches: Patch[]
  inverse: Patch[]
  gesture: string | null
}

export interface History<T> {
  present: T
  past: HistoryEntry[]
  future: HistoryEntry[]
}

export const HISTORY_LIMIT = 500

export function change<T extends Objectish>(history: History<T>, recipe: (draft: Draft<T>) => void, gesture: string | null): History<T> {
  const [present, patches, inverse] = produceWithPatches(history.present, recipe)
  if (patches.length === 0) return history
  const last = history.past.at(-1)
  if (gesture !== null && last?.gesture === gesture) {
    const merged: HistoryEntry = {
      patches: [...last.patches, ...patches],
      inverse: [...inverse, ...last.inverse],
      gesture,
    }
    return { present, past: [...history.past.slice(0, -1), merged], future: [] }
  }
  const past = [...history.past, { patches, inverse, gesture }].slice(-HISTORY_LIMIT)
  return { present, past, future: [] }
}

export function undo<T extends Objectish>(history: History<T>): History<T> {
  const entry = history.past.at(-1)
  if (!entry) return history
  return {
    present: applyPatches(history.present, entry.inverse),
    past: history.past.slice(0, -1),
    future: [entry, ...history.future],
  }
}

export function redo<T extends Objectish>(history: History<T>): History<T> {
  const [entry, ...future] = history.future
  if (!entry) return history
  return {
    present: applyPatches(history.present, entry.patches),
    past: [...history.past, { ...entry, gesture: null }],
    future,
  }
}
