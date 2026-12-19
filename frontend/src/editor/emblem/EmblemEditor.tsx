import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { newDrawnPart, newIconPart, newShapePart, SHAPES, type ShapeName } from '../../model/emblem'
import { newId } from '../../model/ids'
import { findWorld } from '../../model/selectors'
import { resolveWorldLook } from '../../model/styles'
import type { ColorRef, EmblemPart, Group, PathNode } from '../../model/types'
import { useDoc, useDocument } from '../../store/document'
import { NumberField, Select } from '../../ui/fields'
import { ColorField } from '../../ui/paintFields'
import { editElement } from '../inspector/shared'
import { EmblemCanvas } from './EmblemCanvas'
import { IconPicker } from './IconPicker'

type DraftParts = EmblemPart[]

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}

/** The emblem of one world, edited in a modal. Every change goes straight into the document (and its undo history). */
export function EmblemEditor({ worldId, onClose }: { worldId: string; onClose: () => void }) {
  const doc = useDoc()
  const found = findWorld(doc, worldId)
  const [selected, setSelected] = useState<string | null>(null)
  const [pen, setPen] = useState<PathNode[] | null>(null)
  const [picking, setPicking] = useState(false)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => dialog.current?.focus(), [])
  useEffect(() => {
    if (!found) onClose() // the world was deleted, e.g. by an undo
  }, [found, onClose])
  if (!found) return null
  const { element: world, map } = found
  const group = map.elements.find((e): e is Group => e.kind === 'group' && e.id === world.groupId)
  const look = resolveWorldLook(doc, world, group)
  const parts = world.emblem?.parts ?? []
  const part = parts.find((p) => p.id === selected)

  const editParts = (fn: (parts: DraftParts) => void, gesture?: string) =>
    editElement(
      worldId,
      'world',
      (w) => {
        w.emblem ??= { parts: [] }
        fn(w.emblem.parts)
      },
      gesture,
    )
  const editPart = (id: string, fn: (part: EmblemPart) => void, gesture?: string) =>
    editParts((ps) => {
      const p = ps.find((x) => x.id === id)
      if (p) fn(p)
    }, gesture)
  const addPart = (p: EmblemPart) => {
    if (parts.length >= 64) return
    editParts((ps) => void ps.push(p))
    setSelected(p.id)
  }
  const removePart = (id: string) => {
    editParts((ps) => {
      const i = ps.findIndex((p) => p.id === id)
      if (i >= 0) ps.splice(i, 1)
    })
    setSelected(null)
  }
  const movePart = (id: string, by: -1 | 1) =>
    editParts((ps) => {
      const i = ps.findIndex((p) => p.id === id)
      const j = i + by
      if (i < 0 || j < 0 || j >= ps.length) return
      ;[ps[i], ps[j]] = [ps[j]!, ps[i]!]
    })
  const finishPen = (closed: boolean) => {
    const drawn = pen && newDrawnPart(pen, closed)
    setPen(null)
    if (drawn) addPart(drawn)
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    // the editor's own shortcuts must not act on the map behind the dialog
    e.stopPropagation()
    const mod = e.metaKey || e.ctrlKey
    if (e.key === 'Escape') {
      if (pen) setPen(null)
      else if (picking) setPicking(false)
      else onClose()
    } else if (isTyping(e.target)) {
      return
    } else if (pen && e.key === 'Enter') {
      finishPen(false)
    } else if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) useDocument.getState().redo()
      else useDocument.getState().undo()
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
      e.preventDefault()
      removePart(selected)
    }
  }

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="modal emblem-editor" role="dialog" aria-modal="true" aria-label="Emblem editor" tabIndex={-1} onKeyDown={onKeyDown}>
        <header className="modal-header">
          <h2>Emblem of {world.name || 'unnamed world'}</h2>
          <button onClick={onClose}>Done</button>
        </header>
        <div className="emblem-body">
          <div className="emblem-stage">
            <EmblemCanvas
              parts={parts}
              look={look}
              radius={world.radius}
              selected={selected}
              onSelect={setSelected}
              onEditPart={editPart}
              pen={pen}
              onPen={setPen}
              onClosePen={() => finishPen(true)}
            />
            {pen ? (
              <div className="row">
                <span className="muted hint spacer">Click to add points, drag to curve. Click the first point to close the shape.</span>
                <button onClick={() => finishPen(false)} disabled={pen.length < 2}>
                  Finish line
                </button>
                <button onClick={() => setPen(null)}>Cancel</button>
              </div>
            ) : (
              <p className="muted hint">Drag a part to move it; drag the square to resize and the dot to rotate (Shift snaps).</p>
            )}
          </div>
          <div className="emblem-side">
            <div className="row wrap">
              <button className={picking ? 'active' : ''} onClick={() => setPicking(!picking)}>
                Add icon
              </button>
              <button
                onClick={() => {
                  setSelected(null)
                  setPen([])
                }}
              >
                Draw
              </button>
              <Select
                label="Add shape"
                value=""
                options={[{ value: '', label: 'Choose…' }, ...Object.keys(SHAPES).map((s) => ({ value: s, label: s }))]}
                onChange={(shape) => shape && addPart(newShapePart(shape as ShapeName))}
              />
            </div>
            {picking && (
              <IconPicker
                onPick={(icon) => {
                  addPart(newIconPart(icon.name, icon.d))
                  setPicking(false)
                }}
              />
            )}
            <PartsList parts={parts} selected={selected} onSelect={setSelected} onMove={movePart} onRemove={removePart} />
            {part && <PartFields part={part} onEdit={(fn, g) => editPart(part.id, fn, g)} onDuplicate={() => addPart({ ...part, id: newId('ep'), x: part.x + 0.1, y: part.y + 0.1 })} />}
            <footer className="row">
              <span className="spacer" />
              {world.emblem && (
                <button
                  className="danger"
                  onClick={() => {
                    editElement(worldId, 'world', (w) => void (w.emblem = null))
                    setSelected(null)
                  }}
                >
                  Remove emblem
                </button>
              )}
            </footer>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function partLabel(part: EmblemPart, index: number): string {
  if (part.icon) return part.icon.replace(/^game-icons:/, '')
  const shape = Object.entries(SHAPES).find(([, d]) => d === part.d)?.[0]
  return shape ?? `Drawn ${index + 1}`
}

function PartsList({
  parts,
  selected,
  onSelect,
  onMove,
  onRemove,
}: {
  parts: EmblemPart[]
  selected: string | null
  onSelect: (id: string) => void
  onMove: (id: string, by: -1 | 1) => void
  onRemove: (id: string) => void
}) {
  if (parts.length === 0) return <p className="muted">No parts yet: add an icon, a shape or draw one.</p>
  // the top of the list is drawn on top
  return (
    <ul className="parts-list" aria-label="Emblem parts">
      {parts
        .map((part, i) => ({ part, i }))
        .reverse()
        .map(({ part, i }) => (
          <li key={part.id} className={part.id === selected ? 'selected' : ''}>
            <button className="part-name" onClick={() => onSelect(part.id)}>
              {partLabel(part, i)}
            </button>
            <button className="icon" aria-label="Bring forward" disabled={i === parts.length - 1} onClick={() => onMove(part.id, 1)}>
              ↑
            </button>
            <button className="icon" aria-label="Send backward" disabled={i === 0} onClick={() => onMove(part.id, -1)}>
              ↓
            </button>
            <button className="icon" aria-label={`Remove ${partLabel(part, i)}`} onClick={() => onRemove(part.id)}>
              ×
            </button>
          </li>
        ))}
    </ul>
  )
}

function ColorRefField({ label, value, onCommit }: { label: string; value: ColorRef | null; onCommit: (v: ColorRef | null, gesture?: string) => void }) {
  const kind = value === null ? 'none' : value === 'tint' ? 'tint' : 'color'
  return (
    <div className="color-ref">
      <Select
        label={label}
        value={kind}
        options={[
          { value: 'none', label: 'None' },
          { value: 'tint', label: 'World accent' },
          { value: 'color', label: 'Color' },
        ]}
        onChange={(k) => onCommit(k === 'none' ? null : k === 'tint' ? 'tint' : '#e8dcc0')}
      />
      {kind === 'color' && value && <ColorField label={`${label} color`} value={value} onCommit={(c, g) => onCommit(c, g)} />}
    </div>
  )
}

function PartFields({ part, onEdit, onDuplicate }: { part: EmblemPart; onEdit: (fn: (p: EmblemPart) => void, gesture?: string) => void; onDuplicate: () => void }) {
  return (
    <fieldset className="paint part-fields">
      <legend>Selected part</legend>
      <div className="row">
        <ColorRefField label="Fill" value={part.fill} onCommit={(v, g) => onEdit((p) => void (p.fill = v), g)} />
        <ColorRefField label="Stroke" value={part.stroke} onCommit={(v, g) => onEdit((p) => void (p.stroke = v), g)} />
      </div>
      {part.stroke && (
        <NumberField label="Stroke width (% of radius)" value={part.strokeWidth} min={0} step={0.5} onCommit={(v, g) => v !== null && onEdit((p) => void (p.strokeWidth = v), g)} />
      )}
      <div className="row">
        <NumberField label="X" value={round(part.x)} step={0.05} onCommit={(v, g) => v !== null && onEdit((p) => void (p.x = v), g)} />
        <NumberField label="Y" value={round(part.y)} step={0.05} onCommit={(v, g) => v !== null && onEdit((p) => void (p.y = v), g)} />
      </div>
      <div className="row">
        <NumberField label="Size" value={round(part.size)} min={0} exclusiveMin step={0.05} onCommit={(v, g) => v !== null && onEdit((p) => void (p.size = v), g)} />
        <NumberField label="Rotation" value={round(part.rotation)} step={5} onCommit={(v, g) => v !== null && onEdit((p) => void (p.rotation = v), g)} />
      </div>
      <button onClick={onDuplicate}>Duplicate part</button>
    </fieldset>
  )
}

const round = (n: number) => Math.round(n * 1000) / 1000
