import { useCallback, useState } from 'react'
import { getMap } from '../../model/selectors'
import { EMPTY_WORLD_LOOK, resolveWorldLook } from '../../model/styles'
import type { Group, World } from '../../model/types'
import { useDoc } from '../../store/document'
import { useEditor } from '../../store/editor'
import { Checkbox, NumberField, Section, Select, TextArea, TextField } from '../../ui/fields'
import { EmblemEditor } from '../emblem/EmblemEditor'
import { WorldLookEditor } from '../LookEditors'
import { ExitFields, SubmapFields } from './MapLinksFields'
import { Details, editElement, type DraftOf } from './shared'

export function WorldInspector({ world }: { world: World }) {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const map = getMap(doc, mapId)
  const groups = (map?.elements ?? []).filter((e): e is Group => e.kind === 'group')
  const group = groups.find((g) => g.id === world.groupId)
  const edit = (fn: (w: DraftOf<'world'>) => void, gesture?: string) => editElement(world.id, 'world', fn, gesture)
  const inherited = resolveWorldLook(doc, { ...world, overrides: EMPTY_WORLD_LOOK }, group)
  const [editingEmblem, setEditingEmblem] = useState(false)
  const closeEmblem = useCallback(() => setEditingEmblem(false), [])
  return (
    <>
      <Section title="World">
        <label className="field">
          <span>Name</span>
          <TextField aria-label="World name" value={world.name} allowBlank maxLength={200} onCommit={(name, g) => edit((w) => void (w.name = name), g)} />
        </label>
        <div className="row">
          <NumberField label="X" value={world.center.x} onCommit={(v, g) => v !== null && edit((w) => void (w.center.x = v), g)} />
          <NumberField label="Y" value={world.center.y} onCommit={(v, g) => v !== null && edit((w) => void (w.center.y = v), g)} />
        </div>
        <NumberField label="Radius" value={world.radius} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((w) => void (w.radius = v), g)} />
      </Section>
      <Section title="Style">
        <Select
          label="World style"
          value={world.styleId ?? ''}
          options={[{ value: '', label: group ? `From group (${group.name})` : 'Default' }, ...doc.styles.world.map((s) => ({ value: s.id, label: s.name }))]}
          onChange={(v) => edit((w) => void (w.styleId = v || null))}
        />
        <Select
          label="Group"
          value={world.groupId ?? ''}
          options={[{ value: '', label: 'None' }, ...groups.map((g) => ({ value: g.id, label: g.name || 'Unnamed group' }))]}
          onChange={(v) => edit((w) => void (w.groupId = v || null))}
        />
        <Details title="Overrides">
          <WorldLookEditor look={world.overrides} inherited={inherited} nullable onChange={(patch, g) => edit((w) => void Object.assign(w.overrides, patch), g)} />
        </Details>
      </Section>
      <Section title="Emblem">
        <div className="row">
          <span className="muted spacer">{world.emblem ? `${world.emblem.parts.length} part${world.emblem.parts.length === 1 ? '' : 's'}` : 'None'}</span>
          <button onClick={() => setEditingEmblem(true)}>{world.emblem ? 'Edit emblem' : 'Add emblem'}</button>
        </div>
        {editingEmblem && <EmblemEditor worldId={world.id} onClose={closeEmblem} />}
      </Section>
      <Section title="Label">
        <Checkbox label="Show label" checked={world.label.visible} onChange={(v) => edit((w) => void (w.label.visible = v))} />
        <div className="row">
          <Select
            label="Shape"
            value={world.label.variant}
            options={[
              { value: 'plain', label: 'Plain' },
              { value: 'banner', label: 'Banner' },
            ]}
            onChange={(v) => edit((w) => void (w.label.variant = v))}
          />
          <Select
            label="Text style"
            value={world.label.textStyleId ?? ''}
            options={[{ value: '', label: 'Default' }, ...doc.styles.text.map((s) => ({ value: s.id, label: s.name }))]}
            onChange={(v) => edit((w) => void (w.label.textStyleId = v || null))}
          />
        </div>
        <div className="row">
          <NumberField label="Offset X" value={world.label.dx} onCommit={(v, g) => v !== null && edit((w) => void (w.label.dx = v), g)} />
          <NumberField label="Offset Y" value={world.label.dy} onCommit={(v, g) => v !== null && edit((w) => void (w.label.dy = v), g)} />
        </div>
      </Section>
      {map && <SubmapFields map={map} element={world} />}
      {map && <ExitFields map={map} world={world} />}
      <Section title="Lore">
        <TextArea label="Markdown" value={world.lore} maxLength={200_000} onCommit={(v, g) => edit((w) => void (w.lore = v), g)} />
      </Section>
    </>
  )
}
