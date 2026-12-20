import { useEffect } from 'react'
import { translateElements } from '../model/commands'
import { getMap } from '../model/selectors'
import { currentDoc, useDocument } from '../store/document'
import { useEditor, type Tool } from '../store/editor'
import { useExplore } from '../store/explore'
import { copySelection, deleteSelection, duplicateSelection, finishPen, fitView, groupSelection, paste, selectAll, zoomBy } from './actions'
import { chooseTool, editableIds } from './tools'
import { placeWithTool, PLACING_TOOLS } from './usePointer'

const TOOL_KEYS: Record<string, Tool> = { v: 'select', h: 'pan', w: 'world', l: 'link', r: 'region', o: 'ornament', i: 'image', t: 'text' }

/** How far an arrow key pans the view, in screen pixels; with Shift, five times as far. */
export const PAN_STEP = 50

/** Inputs where keys do nothing to the input itself, so shortcuts still apply. */
const KEYLESS_INPUTS = new Set(['checkbox', 'radio', 'button', 'color', 'range'])

function isTyping(target: EventTarget | null): boolean {
  return (
    (target instanceof HTMLInputElement && !KEYLESS_INPUTS.has(target.type)) ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

/** Whether keys go to the map: nothing else has focus, or the canvas itself has it. */
function isOnMap(target: EventTarget | null): boolean {
  return target === document.body || target === document.documentElement || (target instanceof Element && target.closest('svg.canvas') !== null)
}

export type KeyPress = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey' | 'preventDefault'>

function panBy(dx: number, dy: number): void {
  const { mapId, cameras, setCamera } = useEditor.getState()
  const camera = cameras[mapId]
  if (camera) setCamera(mapId, { ...camera, x: camera.x + dx / camera.zoom, y: camera.y + dy / camera.zoom })
}

/** Put down what the tool makes at the view's centre, as a click there would. */
function placeAtCentre(tool: Tool): void {
  const { mapId, cameras, viewport } = useEditor.getState()
  const map = getMap(currentDoc(), mapId)
  const camera = cameras[mapId]
  if (!map || !camera) return
  const centre = { x: camera.x + viewport.width / 2 / camera.zoom, y: camera.y + viewport.height / 2 / camera.zoom }
  placeWithTool(map, tool, centre, camera.zoom)
}

/**
 * A key pressed outside a text field. Shortcuts with ⌘ or Ctrl work wherever the focus is; plain keys act on the map,
 * so only while it has the focus (`onMap`): on a button, a tab or a slider they are that control's own.
 */
export function handleKey(e: KeyPress, onMap: boolean): void {
  const editor = useEditor.getState()
  const { undo, redo, apply } = useDocument.getState()
  const mod = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()
  const editing = editor.mode === 'edit'

  if (mod && key === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
  } else if (mod && key === 'y') {
    e.preventDefault()
    redo()
  } else if (mod && key === '0') {
    e.preventDefault()
    fitView()
  } else if (mod && (key === '=' || key === '+')) {
    e.preventDefault()
    zoomBy(1.25)
  } else if (mod && key === '-') {
    e.preventDefault()
    zoomBy(0.8)
  } else if (editing && mod && key === 'c') {
    copySelection()
  } else if (editing && mod && key === 'v') {
    e.preventDefault()
    paste()
  } else if (editing && mod && key === 'd') {
    e.preventDefault()
    duplicateSelection()
  } else if (editing && mod && key === 'g') {
    e.preventDefault()
    groupSelection()
  } else if (editing && mod && key === 'a') {
    e.preventDefault()
    selectAll()
  } else if (!onMap) {
    return
  } else if (!mod && !e.altKey && (e.key === '+' || e.key === '=')) {
    e.preventDefault()
    zoomBy(1.25)
  } else if (!mod && !e.altKey && e.key === '-') {
    e.preventDefault()
    zoomBy(0.8)
  } else if (e.key.startsWith('Arrow')) {
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (editing && editor.selection.length > 0) {
      // nudge the selection, leaving what lies on a locked or hidden layer
      e.preventDefault()
      const map = getMap(currentDoc(), editor.mapId)
      const ids = map ? editableIds(map, editor.selection) : []
      const step = e.shiftKey ? 10 : 1
      if (ids.length > 0) apply((d) => translateElements(d, ids, dx * step, dy * step))
    } else if (!(dx !== 0 && useExplore.getState().tourAt !== null)) {
      // pan; while a tour is on, ← and → are left to step through it
      e.preventDefault()
      const step = e.shiftKey ? 5 * PAN_STEP : PAN_STEP
      panBy(dx * step, dy * step)
    }
  } else if (!editing) {
    return
  } else if (editor.pen && (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Backspace')) {
    e.preventDefault()
    if (e.key === 'Enter') finishPen()
    else if (e.key === 'Escape') editor.setPen(null)
    else editor.setPen(editor.pen.length > 1 ? editor.pen.slice(0, -1) : null)
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    deleteSelection()
  } else if (e.key === 'Escape') {
    editor.select([])
    editor.setTool('select')
  } else if (e.key === 'Enter' && PLACING_TOOLS.has(editor.tool)) {
    e.preventDefault()
    placeAtCentre(editor.tool)
  } else if (!mod && !e.altKey && TOOL_KEYS[key]) {
    chooseTool(TOOL_KEYS[key], getMap(currentDoc(), editor.mapId))
  }
}

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTyping(e.target)) handleKey(e, isOnMap(e.target))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
