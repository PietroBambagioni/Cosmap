import { current, isDraft } from 'immer'
import type { DocDraft } from '../store/document'
import { newId } from './ids'
import { EMPTY_LINK_LOOK, EMPTY_TEXT_LOOK, EMPTY_WORLD_LOOK } from './styles'
import type { ProjectDoc } from './types'

export type StyleKind = 'world' | 'link' | 'text'

export function addStyle(draft: DocDraft, kind: StyleKind, name: string): string {
  const id = newId(`${kind[0]}s`)
  switch (kind) {
    case 'world':
      draft.styles.world.push({ id, name, look: { ...EMPTY_WORLD_LOOK } })
      break
    case 'link':
      draft.styles.link.push({ id, name, look: { ...EMPTY_LINK_LOOK } })
      break
    case 'text':
      draft.styles.text.push({ id, name, look: { ...EMPTY_TEXT_LOOK } })
      break
  }
  return id
}

export function duplicateStyle(draft: DocDraft, kind: StyleKind, id: string): string | null {
  const list = draft.styles[kind] as { id: string; name: string; look: object }[]
  const original = list.find((s) => s.id === id)
  if (!original) return null
  const plain = isDraft(original) ? current(original) : original
  const copy = { ...structuredClone(plain), id: newId(`${kind[0]}s`), name: `${original.name} copy` }
  list.splice(list.indexOf(original) + 1, 0, copy)
  return copy.id
}

/** How many elements use a style. */
export function styleUsage(doc: ProjectDoc, kind: StyleKind, id: string): number {
  let count = 0
  for (const map of doc.maps) {
    for (const e of map.elements) {
      if (kind === 'world' && ((e.kind === 'world' && e.styleId === id) || (e.kind === 'group' && e.worldStyleId === id))) count++
      if (kind === 'link' && e.kind === 'link' && e.styleId === id) count++
      if (kind === 'text') {
        if (e.kind === 'text' && e.styleId === id) count++
        if (e.kind === 'world' && e.label.textStyleId === id) count++
        if (e.kind === 'group' && e.label.textStyleId === id) count++
      }
    }
  }
  return count
}

/** Delete a style; elements that used it fall back to the next level of inheritance. */
export function deleteStyle(draft: DocDraft, kind: StyleKind, id: string): void {
  if (kind === 'world') draft.styles.world = draft.styles.world.filter((s) => s.id !== id)
  if (kind === 'link') draft.styles.link = draft.styles.link.filter((s) => s.id !== id)
  if (kind === 'text') draft.styles.text = draft.styles.text.filter((s) => s.id !== id)
  for (const map of draft.maps) {
    for (const e of map.elements) {
      if (kind === 'world' && e.kind === 'world' && e.styleId === id) e.styleId = null
      if (kind === 'world' && e.kind === 'group' && e.worldStyleId === id) e.worldStyleId = null
      if (kind === 'link' && e.kind === 'link' && e.styleId === id) e.styleId = null
      if (kind === 'text') {
        if (e.kind === 'text' && e.styleId === id) e.styleId = null
        if (e.kind === 'world' && e.label.textStyleId === id) e.label.textStyleId = null
        if (e.kind === 'group' && e.label.textStyleId === id) e.label.textStyleId = null
      }
    }
  }
}
