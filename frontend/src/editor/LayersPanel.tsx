import { useState } from 'react'
import { deleteElements } from '../model/commands'
import { newLayer } from '../model/factory'
import { getMap } from '../model/selectors'
import type { Layer } from '../model/types'
import { useDoc, useDocument } from '../store/document'
import { useEditor } from '../store/editor'
import { TextField } from '../ui/fields'
import { ZoomRangeFields } from './ZoomRangeFields'
import { Icon } from '../ui/icons'

export function LayersPanel() {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const activeLayerId = useEditor((s) => s.activeLayerId)
  const apply = useDocument((s) => s.apply)
  const map = getMap(doc, mapId)
  if (!map) return null

  const editLayer = (layerId: string, edit: (layer: Layer) => void, gesture?: string) =>
    apply((d) => {
      const layer = d.maps.find((m) => m.id === mapId)?.layers.find((l) => l.id === layerId)
      if (layer) edit(layer)
    }, gesture)

  const move = (index: number, delta: number) =>
    apply((d) => {
      const layers = d.maps.find((m) => m.id === mapId)?.layers
      if (!layers) return
      const target = index + delta
      if (target < 0 || target >= layers.length) return
      const [layer] = layers.splice(index, 1)
      if (layer) layers.splice(target, 0, layer)
    })

  const add = () => {
    const layer = newLayer(`Layer ${map.layers.length + 1}`)
    apply((d) => void d.maps.find((m) => m.id === mapId)?.layers.push(layer))
    useEditor.getState().setActiveLayer(layer.id)
  }

  // top of the list = drawn last = in front
  const ordered = map.layers.map((layer, index) => ({ layer, index })).reverse()
  return (
    <div className="layers">
      <div className="row">
        <h3 className="spacer">Layers</h3>
        <button onClick={add}>Add layer</button>
      </div>
      <ul>
        {ordered.map(({ layer, index }) => (
          <LayerRow
            key={layer.id}
            layer={layer}
            active={layer.id === activeLayerId}
            elementCount={map.elements.filter((e) => e.layerId === layer.id).length}
            canDelete={map.layers.length > 1}
            onActivate={() => useEditor.getState().setActiveLayer(layer.id)}
            onEdit={(edit, gesture) => editLayer(layer.id, edit, gesture)}
            onRaise={() => move(index, 1)}
            onLower={() => move(index, -1)}
            onDelete={() =>
              apply((d) => {
                const m = d.maps.find((x) => x.id === mapId)
                if (!m) return
                deleteElements(
                  d,
                  m.elements.filter((e) => e.layerId === layer.id).map((e) => e.id),
                )
                m.layers = m.layers.filter((l) => l.id !== layer.id)
              })
            }
          />
        ))}
      </ul>
    </div>
  )
}

interface RowProps {
  layer: Layer
  active: boolean
  elementCount: number
  canDelete: boolean
  onActivate: () => void
  onEdit: (edit: (layer: Layer) => void, gesture?: string) => void
  onRaise: () => void
  onLower: () => void
  onDelete: () => void
}

function LayerRow({ layer, active, elementCount, canDelete, onActivate, onEdit, onRaise, onLower, onDelete }: RowProps) {
  const [confirming, setConfirming] = useState(false)
  const [open, setOpen] = useState(false)
  return (
    <li className={active ? 'layer active' : 'layer'} data-testid={`layer-${layer.name}`}>
      <div className="row">
        <button
          className="icon"
          aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
          aria-pressed={!layer.visible}
          onClick={() => onEdit((l) => void (l.visible = !l.visible))}
        >
          <Icon name={layer.visible ? 'eye' : 'eyeOff'} />
        </button>
        <button
          className="icon"
          aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
          aria-pressed={layer.locked}
          onClick={() => onEdit((l) => void (l.locked = !l.locked))}
        >
          <Icon name={layer.locked ? 'lock' : 'unlock'} />
        </button>
        <TextField
          className="layer-name"
          aria-label="Layer name"
          value={layer.name}
          maxLength={200}
          onFocus={onActivate}
          onCommit={(name, gesture) => onEdit((l) => void (l.name = name), gesture)}
        />
        <span className="muted count">{elementCount}</span>
        <button className="icon" aria-label={`Raise ${layer.name}`} onClick={onRaise}>
          <Icon name="up" />
        </button>
        <button className="icon" aria-label={`Lower ${layer.name}`} onClick={onLower}>
          <Icon name="down" />
        </button>
        <button className="icon" aria-label={`Zoom range of ${layer.name}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="more" />
        </button>
        {canDelete && !confirming && (
          <button className="icon" aria-label={`Delete ${layer.name}`} onClick={() => setConfirming(true)}>
            <Icon name="close" />
          </button>
        )}
      </div>
      {confirming && (
        <div className="row confirm">
          <span>{elementCount > 0 ? `Delete with its ${elementCount} elements?` : 'Delete this layer?'}</span>
          <button className="danger" onClick={onDelete}>
            Delete
          </button>
          <button onClick={() => setConfirming(false)}>Keep</button>
        </div>
      )}
      {open && (
        <ZoomRangeFields
          minZoom={layer.minZoom}
          maxZoom={layer.maxZoom}
          onChange={(range, g) => onEdit((l) => Object.assign(l, range), g)}
        />
      )}
    </li>
  )
}
