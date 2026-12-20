import type { ProjectDoc } from '../model/types'

export type Loaded = { ok: true; doc: ProjectDoc } | { ok: false; error: string }

/**
 * The project embedded in the page. The backend validated it before export, so this only
 * guards against a file that was never filled in, was truncated, or was edited by hand.
 */
export function readEmbeddedProject(text: string | null | undefined): Loaded {
  let data: unknown
  try {
    data = JSON.parse(text ?? '')
  } catch {
    return { ok: false, error: 'This viewer does not contain a project. Export it again from Worldmap.' }
  }
  if (!isProjectDoc(data)) return { ok: false, error: 'The project in this file is damaged or from an incompatible version.' }
  return { ok: true, doc: data }
}

function isProjectDoc(data: unknown): data is ProjectDoc {
  if (typeof data !== 'object' || data === null) return false
  const doc = data as Partial<ProjectDoc>
  return (
    doc.schemaVersion === 8 &&
    typeof doc.rootMapId === 'string' &&
    Array.isArray(doc.maps) &&
    doc.maps.some((m) => m?.id === doc.rootMapId && Array.isArray(m.elements) && Array.isArray(m.layers)) &&
    typeof doc.styles === 'object' &&
    typeof doc.defaults === 'object' &&
    Array.isArray(doc.metrics) &&
    Array.isArray(doc.requirements) &&
    Array.isArray(doc.views)
  )
}
