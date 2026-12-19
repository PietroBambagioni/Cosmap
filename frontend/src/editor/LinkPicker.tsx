import { useEffect, useRef, useState } from 'react'
import { addElement } from '../model/commands'
import { newLink } from '../model/factory'
import { getMap } from '../model/selectors'
import type { World } from '../model/types'
import { currentDoc, useDoc, useDocument } from '../store/document'
import { useEditor, type LinkPick } from '../store/editor'
import { targetLayerId } from './tools'

const WIDTH = 240
/** Past this many worlds the list gets a filter. */
const FILTER_FROM = 8

/** The question a link drawn to another map asks: which of that map's worlds it joins. */
export function LinkPicker() {
  const pick = useEditor((s) => s.linkPick)
  return pick ? <Picker key={`${pick.sourceId}/${pick.mapId}`} pick={pick} /> : null
}

function Picker({ pick }: { pick: LinkPick }) {
  const doc = useDoc()
  const viewport = useEditor((s) => s.viewport)
  const [filter, setFilter] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const close = () => useEditor.getState().setLinkPick(null)

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) useEditor.getState().setLinkPick(null)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])

  const target = getMap(doc, pick.mapId)
  if (!target) return null
  const worlds = target.elements
    .filter((e): e is World => e.kind === 'world')
    .sort((a, b) => a.name.localeCompare(b.name))
  const shown = worlds.filter((w) => w.name.toLowerCase().includes(filter.trim().toLowerCase()))

  const choose = (worldId: string) => {
    const editor = useEditor.getState()
    const map = getMap(currentDoc(), editor.mapId)
    const layerId = map ? targetLayerId(map, editor.activeLayerId) : null
    if (map && layerId) {
      const link = newLink(layerId, map.id, pick.sourceId, worldId)
      link.target = { mapId: pick.mapId, worldId }
      useDocument.getState().apply((d) => addElement(d, map.id, link))
      editor.select([link.id])
    }
    close()
  }

  return (
    <div
      ref={box}
      className="link-picker"
      role="dialog"
      aria-label={`Link to a world in ${target.name}`}
      style={{ left: Math.max(8, Math.min(pick.at.x, viewport.width - WIDTH - 8)), top: Math.max(8, Math.min(pick.at.y, viewport.height - 280)), width: WIDTH }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="link-picker-title">Link to a world in {target.name}</div>
      {worlds.length > FILTER_FROM && <input autoFocus aria-label="Filter worlds" placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      <div className="link-picker-list">
        {worlds.length === 0 && <p className="muted">No worlds in {target.name} yet.</p>}
        {shown.map((w, i) => (
          <button key={w.id} autoFocus={worlds.length <= FILTER_FROM && i === 0} onClick={() => choose(w.id)}>
            {w.name || 'Unnamed world'}
          </button>
        ))}
      </div>
    </div>
  )
}
