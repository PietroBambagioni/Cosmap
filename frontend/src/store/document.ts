import type { Draft } from 'immer'
import { create } from 'zustand'
import type { ProjectDoc } from '../model/types'
import { change, redo, undo, type History } from './history'

export type DocDraft = Draft<ProjectDoc>
export type Recipe = (draft: DocDraft) => void

interface DocumentStore {
  history: History<ProjectDoc> | null
  load: (doc: ProjectDoc) => void
  unload: () => void
  /** Apply an edit. Edits sharing a gesture id (one drag) undo as one step. */
  apply: (recipe: Recipe, gesture?: string) => void
  undo: () => void
  redo: () => void
}

export const useDocument = create<DocumentStore>()((set) => ({
  history: null,
  load: (doc) => set({ history: { present: doc, past: [], future: [] } }),
  unload: () => set({ history: null }),
  apply: (recipe, gesture) =>
    set((s) => (s.history ? { history: change(s.history, recipe, gesture ?? null) } : s)),
  undo: () => set((s) => (s.history ? { history: undo(s.history) } : s)),
  redo: () => set((s) => (s.history ? { history: redo(s.history) } : s)),
}))

/** The current document. Only call from components rendered while a project is open. */
export function useDoc(): ProjectDoc {
  const doc = useDocument((s) => s.history?.present)
  if (!doc) throw new Error('no project is open')
  return doc
}

export function currentDoc(): ProjectDoc {
  const doc = useDocument.getState().history?.present
  if (!doc) throw new Error('no project is open')
  return doc
}
