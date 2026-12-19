import type { StyleKind } from '../../model/styleCommands'
import type { MapDoc, MapElement, ProjectDoc } from '../../model/types'
import { useDocument, type DocDraft } from '../../store/document'
import { Section, Select } from '../../ui/fields'
import { deleteSelection } from '../actions'
import { ZoomRangeFields } from '../ZoomRangeFields'
import { MoveToSubmap } from './MapLinksFields'

export type DraftElement = DocDraft['maps'][number]['elements'][number]
export type DraftOf<K extends MapElement['kind']> = Extract<DraftElement, { kind: K }>

/**
 * The options of a style menu, and the option an element with a given style shows. With no style an element uses the
 * first style, the default, and shows it. `inherit` labels the empty choice where no style means another element's
 * (a group's), and keeps it in the menu.
 */
export function styleMenu(ctx: Pick<ProjectDoc, 'styles'>, kind: StyleKind, inherit?: string) {
  const styles = (ctx.styles[kind] as { id: string; name: string }[]).map((s) => ({ value: s.id, label: s.name }))
  return {
    options: inherit === undefined ? styles : [{ value: '', label: inherit }, ...styles],
    shown: (styleId: string | null) => styleId ?? (inherit === undefined ? (styles[0]?.value ?? '') : ''),
  }
}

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
