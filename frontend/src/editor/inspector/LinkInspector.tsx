import { useEffect, useRef } from 'react'
import { findElement } from '../../model/selectors'
import { EMPTY_LINK_LOOK, resolveLinkLook } from '../../model/styles'
import type { Link, World } from '../../model/types'
import { useDoc } from '../../store/document'
import { useEditor } from '../../store/editor'
import { Checkbox, NumberField, Section, Select, TextArea, TextField } from '../../ui/fields'
import { LinkLookEditor } from '../LookEditors'
import { Details, editElement, styleMenu, type DraftOf } from './shared'

export function LinkInspector({ link }: { link: Link }) {
  const doc = useDoc()
  const linkStyles = styleMenu(doc, 'link')
  const edit = (fn: (l: DraftOf<'link'>) => void, gesture?: string) =>
    editElement(link.id, 'link', fn, gesture)
  const worldName = (id: string) => {
    for (const map of doc.maps) {
      const w = map.elements.find((e) => e.id === id)
      if (w?.kind === 'world') return w.name || 'Unnamed world'
    }
    return '?'
  }
  // a link just made from the keyboard: its name is the next thing to give it
  const focus = useEditor((s) => s.focusRequest === link.id)
  const nameField = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!focus) return
    nameField.current?.focus()
    useEditor.getState().requestFocus(null)
  }, [focus])
  const map = findElement(doc, link.id)?.map
  const worlds = (map?.elements ?? []).filter((e): e is World => e.kind === 'world').sort((a, b) => a.name.localeCompare(b.name))
  /** An end on the link's own map can be moved to another of its worlds; an end in another map is shown as it is. */
  const endField = (end: 'source' | 'target', label: string) => {
    const at = link[end]
    if (!map || at.mapId !== map.id) {
      return (
        <label className="field">
          <span>{label}</span>
          <select disabled value="">
            <option value="">
              {worldName(at.worldId)} ({doc.maps.find((m) => m.id === at.mapId)?.name ?? '?'})
            </option>
          </select>
        </label>
      )
    }
    const other = link[end === 'source' ? 'target' : 'source'].worldId
    return (
      <Select
        label={label}
        value={at.worldId}
        options={worlds.filter((w) => w.id !== other).map((w) => ({ value: w.id, label: w.name || 'Unnamed world' }))}
        onChange={(worldId) => edit((l) => void (l[end] = { mapId: map.id, worldId }))}
      />
    )
  }
  return (
    <>
      <Section title="Link">
        <p className="muted">
          {worldName(link.source.worldId)} {link.direction === 'both' ? '⟷' : '→'} {worldName(link.target.worldId)}
        </p>
        <div className="row">
          {endField('source', 'From')}
          {endField('target', 'To')}
        </div>
        <label className="field">
          <span>Name</span>
          <TextField
            ref={nameField}
            aria-label="Link name"
            value={link.name}
            allowBlank
            maxLength={200}
            onCommit={(name, g) => edit((l) => void (l.name = name), g)}
          />
        </label>
        <div className="row">
          <Select
            label="Direction"
            value={link.direction}
            options={[
              { value: 'forward', label: 'One way' },
              { value: 'both', label: 'Both ways' },
            ]}
            onChange={(v) => edit((l) => void (l.direction = v))}
          />
          <button className="align-end" onClick={() => edit(reverseLink)}>
            Reverse
          </button>
        </div>
        <Select
          label="Style"
          value={linkStyles.shown(link.styleId)}
          options={linkStyles.options}
          onChange={(v) => edit((l) => void (l.styleId = v || null))}
        />
        <Details title="Overrides">
          <LinkLookEditor
            look={link.overrides}
            inherited={resolveLinkLook(doc, link.styleId, EMPTY_LINK_LOOK)}
            nullable
            onChange={(patch, g) => edit((l) => void Object.assign(l.overrides, patch), g)}
          />
        </Details>
        <p className="muted hint">Drag the dots on the link to bend it. Double-click a node to make it smooth or sharp, Alt+click to remove it.</p>
      </Section>
      <Section title="Travel">
        {doc.metrics.map((metric) => (
          <NumberField
            key={metric.id}
            label={`${metric.name} (${metric.unit})`}
            value={link.costs[metric.id] ?? null}
            nullable
            min={0}
            placeholder={`default ${metric.default}`}
            onCommit={(v, g) =>
              edit((l) => {
                if (v === null) delete l.costs[metric.id]
                else l.costs[metric.id] = v
              }, g)
            }
          />
        ))}
        {doc.requirements.length === 0 ? (
          <p className="muted hint">No requirements defined yet.</p>
        ) : (
          <fieldset className="requirements">
            <legend>Requires</legend>
            {doc.requirements.map((r) => (
              <Checkbox
                key={r.id}
                label={r.name}
                checked={link.requires.includes(r.id)}
                onChange={(on) =>
                  edit((l) => {
                    l.requires = on ? [...l.requires, r.id] : l.requires.filter((x) => x !== r.id)
                  })
                }
              />
            ))}
          </fieldset>
        )}
      </Section>
      <Section title="Lore">
        <TextArea label="Markdown" value={link.lore} maxLength={200_000} onCommit={(v, g) => edit((l) => void (l.lore = v), g)} />
      </Section>
    </>
  )
}

function reverseLink(l: DraftOf<'link'>) {
  ;[l.source, l.target] = [l.target, l.source]
  ;[l.sourceHandle, l.targetHandle] = [l.targetHandle, l.sourceHandle]
  l.via.reverse()
  for (const node of l.via) [node.handleIn, node.handleOut] = [node.handleOut, node.handleIn]
}
