import { getMap } from '../../model/selectors'
import type { Group } from '../../model/types'
import { useDoc } from '../../store/document'
import { useEditor } from '../../store/editor'
import { Checkbox, NumberField, Section, Select, TextArea, TextField } from '../../ui/fields'
import { ColorField } from '../../ui/paintFields'
import { PlacementFields } from './DecorationInspectors'
import { SubmapFields } from './MapLinksFields'
import { editElement, type DraftOf } from './shared'

const DEFAULT_HALO = { color: '#9fd08a', padding: 14, blur: 10, opacity: 0.3 }

export function GroupInspector({ group }: { group: Group }) {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const map = getMap(doc, mapId)
  const members = (map?.elements ?? []).filter((e) => e.kind === 'world' && e.groupId === group.id)
  const edit = (fn: (g: DraftOf<'group'>) => void, gesture?: string) => editElement(group.id, 'group', fn, gesture)
  const { halo, label } = group
  return (
    <>
      <Section title="Group">
        <label className="field">
          <span>Name</span>
          <TextField aria-label="Group name" value={group.name} allowBlank maxLength={200} onCommit={(name, g) => edit((x) => void (x.name = name), g)} />
        </label>
        <div className="row">
          <span className="muted spacer">{members.length} worlds</span>
          <button onClick={() => useEditor.getState().select(members.map((m) => m.id))}>Select worlds</button>
        </div>
        <Select
          label="Style of its worlds"
          value={group.worldStyleId ?? ''}
          options={[{ value: '', label: 'Default' }, ...doc.styles.world.map((s) => ({ value: s.id, label: s.name }))]}
          onChange={(v) => edit((x) => void (x.worldStyleId = v || null))}
        />
      </Section>
      <Section title="Halo">
        <Checkbox label="Show halo" checked={halo !== null} onChange={(on) => edit((x) => void (x.halo = on ? DEFAULT_HALO : null))} />
        {halo && (
          <>
            <ColorField label="Color" value={halo.color} onCommit={(color, g) => edit((x) => void (x.halo && (x.halo.color = color)), g)} />
            <div className="row">
              <NumberField label="Padding" value={halo.padding} min={0} onCommit={(v, g) => v !== null && edit((x) => void (x.halo && (x.halo.padding = v)), g)} />
              <NumberField label="Blur" value={halo.blur} min={0} onCommit={(v, g) => v !== null && edit((x) => void (x.halo && (x.halo.blur = v)), g)} />
              <NumberField label="Opacity" value={halo.opacity} min={0} max={1} step={0.05} onCommit={(v, g) => v !== null && edit((x) => void (x.halo && (x.halo.opacity = v)), g)} />
            </div>
          </>
        )}
      </Section>
      <Section title="Label">
        <Checkbox label="Show label" checked={label.visible} onChange={(v) => edit((x) => void (x.label.visible = v))} />
        <Select
          label="Text style"
          value={label.textStyleId ?? ''}
          options={[{ value: '', label: 'Default' }, ...doc.styles.text.map((s) => ({ value: s.id, label: s.name }))]}
          onChange={(v) => edit((x) => void (x.label.textStyleId = v || null))}
        />
        {map && <PlacementFields placement={label.placement} map={map} onChange={(placement, g) => edit((x) => void (x.label.placement = placement), g)} />}
      </Section>
      {map && <SubmapFields map={map} element={group} />}
      <Section title="Lore">
        <TextArea label="Markdown" value={group.lore} maxLength={200_000} onCommit={(v, g) => edit((x) => void (x.lore = v), g)} />
      </Section>
    </>
  )
}
