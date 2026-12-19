import { useState } from 'react'
import { goToMap } from '../../explore/navigation'
import { addElement, deleteElements, moveToSubmap } from '../../model/commands'
import { mapExits } from '../../model/exits'
import { newLink } from '../../model/factory'
import { ensureSubmap, removeSubmap } from '../../model/projectCommands'
import { mapTrail, mapTree } from '../../model/selectors'
import type { Group, MapDoc, World } from '../../model/types'
import { useDoc, useDocument } from '../../store/document'
import { useEditor } from '../../store/editor'
import { Section } from '../../ui/fields'
import { targetLayerId } from '../tools'

/** Create, open or delete the map a world or group opens. */
export function SubmapFields({ map, element }: { map: MapDoc; element: World | Group }) {
  const doc = useDoc()
  const [confirming, setConfirming] = useState(false)
  const submap = element.submapId ? doc.maps.find((m) => m.id === element.submapId) : undefined
  const create = () => {
    let id: string | null = null
    useDocument.getState().apply((d) => {
      id = ensureSubmap(d, map.id, element.id)
    })
    if (id) goToMap(id)
  }
  return (
    <Section title="Submap">
      {submap ? (
        <>
          <div className="row">
            <span className="spacer">{submap.name}</span>
            <button onClick={() => goToMap(submap.id)}>Open submap</button>
            {!confirming && (
              <button className="danger" onClick={() => setConfirming(true)}>
                Delete…
              </button>
            )}
          </div>
          {confirming && (
            <div className="row confirm">
              <span>Delete {submap.name}, everything in it and every link into it?</span>
              <button className="danger" onClick={() => useDocument.getState().apply((d) => removeSubmap(d, element.id))}>
                Delete submap
              </button>
              <button onClick={() => setConfirming(false)}>Keep</button>
            </div>
          )}
        </>
      ) : (
        <button onClick={create}>Create submap</button>
      )}
    </Section>
  )
}

/** Links from this world to worlds of other maps. */
export function ExitFields({ map, world }: { map: MapDoc; world: World }) {
  const doc = useDoc()
  const exits = mapExits(doc, map).filter((x) => x.local.id === world.id)
  // every other map with a world in it, in tree order, named by its trail from the root
  const others = mapTree(doc)
    .filter(({ map: m }) => m.id !== map.id && m.elements.some((e) => e.kind === 'world'))
    .map(({ map: m }) => ({ map: m, label: m.id === map.parent?.mapId ? `${m.name} (parent)` : mapTrail(doc, m.id).map((t) => t.name).join(' › ') }))
  if (others.length === 0 && exits.length === 0) return null
  const connect = (value: string) => {
    const [otherMapId, otherWorldId] = value.split('/')
    if (!otherMapId || !otherWorldId) return
    const layerId = map.layers.find((l) => l.name === 'Links' && l.visible && !l.locked)?.id ?? targetLayerId(map, useEditor.getState().activeLayerId)
    if (!layerId) return
    const link = { ...newLink(layerId, map.id, world.id, otherWorldId), direction: 'both' as const }
    link.target = { mapId: otherMapId, worldId: otherWorldId }
    useDocument.getState().apply((d) => addElement(d, map.id, link))
  }
  return (
    <Section title="Ways to other maps">
      {exits.map((x) => (
        <div key={x.link.id} className="row">
          <button className="link spacer" onClick={() => goToMap(x.otherMapId, x.otherWorldId)}>
            ⇢ {x.otherName || 'Unnamed world'} <span className="muted">({doc.maps.find((m) => m.id === x.otherMapId)?.name})</span>
          </button>
          <button className="icon" aria-label={`Remove the way to ${x.otherName}`} onClick={() => useDocument.getState().apply((d) => deleteElements(d, [x.link.id]))}>
            ×
          </button>
        </div>
      ))}
      {others.length > 0 && (
        <label className="field">
          <span>Connect to</span>
          <select aria-label="Connect to a world in another map" value="" onChange={(e) => connect(e.target.value)}>
            <option value="">A world in…</option>
            {others.map(({ map: m, label }) => (
              <optgroup key={m.id} label={label}>
                {m.elements
                  .filter((e): e is World => e.kind === 'world')
                  .map((w) => (
                    <option key={w.id} value={`${m.id}/${w.id}`}>
                      {w.name || 'Unnamed world'}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
    </Section>
  )
}

const NEW_SUBMAP = '\u0000new'

/** Move the selected elements into a submap of their map: a new one, opened where they were, or one it has. */
export function MoveToSubmap({ map, ids }: { map: MapDoc; ids: readonly string[] }) {
  const doc = useDoc()
  const submaps = doc.maps.filter((m) => m.parent?.mapId === map.id && !ids.includes(m.parent.elementId))
  const move = (value: string) => {
    if (!value) return
    let opener: string | null = null
    useDocument.getState().apply((d) => {
      opener = moveToSubmap(d, map.id, ids, value === NEW_SUBMAP ? { kind: 'new', name: 'New submap' } : { kind: 'existing', mapId: value })
    })
    if (opener) useEditor.getState().select([opener])
  }
  return (
    <label className="field">
      <span>Move to submap</span>
      <select aria-label="Move to a submap" value="" onChange={(e) => move(e.target.value)}>
        <option value="">Choose…</option>
        <option value={NEW_SUBMAP}>A new submap, opened here</option>
        {submaps.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  )
}
