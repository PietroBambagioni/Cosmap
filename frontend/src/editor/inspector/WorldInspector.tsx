import { useCallback, useState } from 'react'
import { getMap } from '../../model/selectors'
import { EMPTY_WORLD_LOOK, resolveWorldLook } from '../../model/styles'
import type { Group, World } from '../../model/types'
import { useDoc } from '../../store/document'
import { useEditor } from '../../store/editor'
import { Checkbox, NumberField, Section, Select, TextArea, TextField } from '../../ui/fields'
import { EmblemEditor } from '../emblem/EmblemEditor'
import { WorldLookEditor } from '../LookEditors'
import { linkWorlds, preferredLayerId, targetLayerId } from '../tools'
import { ExitFields, SubmapFields } from './MapLinksFields'
import { Details, editElement, styleMenu, type DraftOf } from './shared'

export function WorldInspector({ world }: { world: World }) {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const map = getMap(doc, mapId)
  const groups = (map?.elements ?? []).filter((e): e is Group => e.kind === 'group')
  const group = groups.find((g) => g.id === world.groupId)
  const worldStyles = styleMenu(doc, 'world', group ? `From group (${group.name})` : undefined)
  const textStyles = styleMenu(doc, 'text')
  const edit = (fn: (w: DraftOf<'world'>) => void, gesture?: string) => editElement(world.id, 'world', fn, gesture)
  const inherited = resolveWorldLook(doc, { ...world, overrides: EMPTY_WORLD_LOOK }, group)
  const [editingEmblem, setEditingEmblem] = useState(false)
  const closeEmblem = useCallback(() => setEditingEmblem(false), [])
  const others = (map?.elements ?? []).filter((e): e is World => e.kind === 'world' && e.id !== world.id).sort((a, b) => a.name.localeCompare(b.name))
  /** The link tool's link, made without a pointer; the new link is selected, with its name field focused. */
  const addLink = (targetId: string) => {
    const layerId = map && (preferredLayerId(map, 'link') ?? targetLayerId(map, useEditor.getState().activeLayerId))
    if (!map || !layerId || !targetId) return
    useEditor.getState().requestFocus(linkWorlds(map, layerId, world.id, { mapId: map.id, worldId: targetId }))
  }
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
        {others.length > 0 && (
          <Select
            label="Add link to…"
            value=""
            options={[{ value: '', label: 'Choose a world' }, ...others.map((w) => ({ value: w.id, label: w.name || 'Unnamed world' }))]}
            onChange={addLink}
          />
        )}
      </Section>
      <Section title="Style">
        <Select
          label="World style"
          value={worldStyles.shown(world.styleId)}
          options={worldStyles.options}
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
            value={textStyles.shown(world.label.textStyleId)}
            options={textStyles.options}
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
