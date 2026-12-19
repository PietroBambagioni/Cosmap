import { useEffect } from 'react'
import { translateElements } from '../model/commands'
import { getMap } from '../model/selectors'
import { currentDoc, useDocument } from '../store/document'
import { useEditor, type Tool } from '../store/editor'
import { copySelection, deleteSelection, duplicateSelection, finishPen, fitView, groupSelection, paste, selectAll, zoomBy } from './actions'
import { chooseTool } from './tools'

const TOOL_KEYS: Record<string, Tool> = { v: 'select', h: 'pan', w: 'world', l: 'link', r: 'region', o: 'ornament', i: 'image', t: 'text' }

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

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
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
      } else if (!editing) {
        return
      } else if (mod && key === 'c') {
        copySelection()
      } else if (mod && key === 'v') {
        e.preventDefault()
        paste()
      } else if (mod && key === 'd') {
        e.preventDefault()
        duplicateSelection()
      } else if (mod && key === 'g') {
        e.preventDefault()
        groupSelection()
      } else if (mod && key === 'a') {
        e.preventDefault()
        selectAll()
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
      } else if (e.key.startsWith('Arrow') && editor.selection.length > 0) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        const ids = editor.selection
        apply((d) => translateElements(d, ids, dx, dy))
      } else if (!mod && !e.altKey && TOOL_KEYS[key]) {
        chooseTool(TOOL_KEYS[key], getMap(currentDoc(), editor.mapId))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
