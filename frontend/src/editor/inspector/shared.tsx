import type { MapDoc, MapElement } from '../../model/types'
import { useDocument, type DocDraft } from '../../store/document'
import { Section, Select } from '../../ui/fields'
import { deleteSelection } from '../actions'
import { ZoomRangeFields } from '../ZoomRangeFields'
import { MoveToSubmap } from './MapLinksFields'

export type DraftElement = DocDraft['maps'][number]['elements'][number]
export type DraftOf<K extends MapElement['kind']> = Extract<DraftElement, { kind: K }>

/** Apply an edit to one element of the current document. */
export function editElement<K extends MapElement['kind']>(id: string, kind: K, edit: (element: DraftOf<K>) => void, gesture?: string) {
  useDocument.getState().apply((d) => {
    for (const map of d.maps) {
      const element = map.elements.find((e) => e.id === id)
      if (element?.kind === kind) edit(element as DraftOf<K>)
    }
  }, gesture)
}

export function CommonFields({ map, element }: { map: MapDoc; element: MapElement }) {
  const apply = useDocument((s) => s.apply)
  const editAny = (fn: (e: DraftElement) => void, gesture?: string) =>
    apply((d) => {
      const e = d.maps.find((m) => m.id === map.id)?.elements.find((x) => x.id === element.id)
      if (e) fn(e)
    }, gesture)
  return (
    <>
      <Section title="Placement">
        <Select
          label="Layer"
          value={element.layerId}
          options={map.layers.map((l) => ({ value: l.id, label: l.name }))}
          onChange={(layerId) => editAny((e) => void (e.layerId = layerId))}
        />
        <ZoomRangeFields minZoom={element.minZoom} maxZoom={element.maxZoom} onChange={(range, g) => editAny((e) => Object.assign(e, range), g)} />
        {element.kind !== 'link' && <MoveToSubmap map={map} ids={[element.id]} />}
      </Section>
      <button className="danger" onClick={deleteSelection}>
        Delete
      </button>
    </>
  )
}

/** A collapsible block, closed by default. */
export function Details({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="panel-section details">
      <summary>{title}</summary>
      {children}
    </details>
  )
}
