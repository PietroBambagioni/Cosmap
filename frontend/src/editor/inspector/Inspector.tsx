import { frameAbout } from '../../model/frame'
import { getMap } from '../../model/selectors'
import type { Frame, MapDoc, MapElement } from '../../model/types'
import { useDoc, useDocument } from '../../store/document'
import { useEditor } from '../../store/editor'
import { NumberField, Section, Select, TextField } from '../../ui/fields'
import { deleteSelection, groupSelection } from '../actions'
import { ImageInspector, OrnamentInspector, RegionInspector, TextInspector } from './DecorationInspectors'
import { GroupInspector } from './GroupInspector'
import { LinkInspector } from './LinkInspector'
import { ArrangeFields } from './ArrangeFields'
import { MoveToSubmap } from './MapLinksFields'
import { CommonFields } from './shared'
import { WorldInspector } from './WorldInspector'
import { WorldsInspector } from './WorldsInspector'

export function Inspector() {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const selection = useEditor((s) => s.selection)
  const map = getMap(doc, mapId)
  if (!map) return null
  const selected = map.elements.filter((e) => selection.includes(e.id))
  if (selected.length === 0) return <MapInspector map={map} />
  if (selected.length > 1) {
    const worlds = selected.filter((e) => e.kind === 'world')
    return worlds.length === selected.length ? <WorldsInspector map={map} worlds={worlds} /> : <MultiInspector map={map} elements={selected} />
  }
  const element = selected[0]!
  return (
    <div className="inspector">
      {element.kind === 'world' && <WorldInspector world={element} />}
      {element.kind === 'link' && <LinkInspector link={element} />}
      {element.kind === 'group' && <GroupInspector group={element} />}
      {element.kind === 'region' && <RegionInspector region={element} />}
      {element.kind === 'ornament' && <OrnamentInspector ornament={element} />}
      {element.kind === 'image' && <ImageInspector image={element} />}
      {element.kind === 'text' && <TextInspector text={element} map={map} />}
      <CommonFields map={map} element={element} />
    </div>
  )
}

function MapInspector({ map }: { map: MapDoc }) {
  const apply = useDocument((s) => s.apply)
  return (
    <div className="inspector">
      <Section title="Map">
        <label className="field">
          <span>Name</span>
          <TextField value={map.name} maxLength={200} onCommit={(name, g) => apply((d) => void (d.maps.find((m) => m.id === map.id)!.name = name), g)} />
        </label>
        <p className="muted">{map.elements.length} elements. Select something to edit it.</p>
      </Section>
      {map.parent && <FrameFields map={map} frame={map.parent.frame} />}
    </div>
  )
}

/** The ring that stands for the opener's border: what the submap is drawn within, and where its doors are. */
function FrameFields({ map, frame }: { map: MapDoc; frame: Frame }) {
  const edit = (fn: (frame: Frame) => void, gesture?: string) =>
    useDocument.getState().apply((d) => {
      const parent = d.maps.find((m) => m.id === map.id)?.parent
      if (parent) fn(parent.frame)
    }, gesture)
  return (
    <Section title="Frame">
      <p className="muted">The border of what opens this map. Zoomed in, the map is drawn within it; links to other maps leave through doors on it.</p>
      <div className="row">
        <NumberField label="Center X" value={frame.center.x} onCommit={(v, g) => v !== null && edit((f) => void (f.center.x = v), g)} />
        <NumberField label="Center Y" value={frame.center.y} onCommit={(v, g) => v !== null && edit((f) => void (f.center.y = v), g)} />
      </div>
      <NumberField label="Frame radius" value={frame.radius} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((f) => void (f.radius = v), g)} />
      <button onClick={() => edit((f) => void Object.assign(f, frameAbout(map.elements)))}>Fit to content</button>
    </Section>
  )
}

function MultiInspector({ map, elements }: { map: MapDoc; elements: MapElement[] }) {
  const apply = useDocument((s) => s.apply)
  const ids = elements.map((e) => e.id)
  const layerIds = new Set(elements.map((e) => e.layerId))
  const commonLayer = layerIds.size === 1 ? [...layerIds][0]! : ''
  const worlds = elements.filter((e) => e.kind === 'world').length
  return (
    <div className="inspector">
      <Section title={`${elements.length} elements selected`}>
        <Select
          label="Layer"
          value={commonLayer}
          options={[...(commonLayer ? [] : [{ value: '', label: 'Mixed' }]), ...map.layers.map((l) => ({ value: l.id, label: l.name }))]}
          onChange={(layerId) =>
            layerId &&
            apply((d) => {
              for (const e of d.maps.find((m) => m.id === map.id)!.elements) if (ids.includes(e.id)) e.layerId = layerId
            })
          }
        />
        <MoveToSubmap map={map} ids={ids} />
        {worlds > 0 && <button onClick={groupSelection}>Group {worlds} worlds (⌘G)</button>}
        <button className="danger" onClick={deleteSelection}>
          Delete
        </button>
      </Section>
      <ArrangeFields map={map} elements={elements} />
    </div>
  )
}
