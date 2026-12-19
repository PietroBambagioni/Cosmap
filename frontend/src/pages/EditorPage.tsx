import { useEffect, useState } from 'react'
import { useDocument } from '../store/document'
import { useEditor, type Mode } from '../store/editor'
import { useExplore } from '../store/explore'
import { closeProject, hasUnsavedChanges, openProject } from '../store/project'
import { Canvas } from '../editor/Canvas'
import { useShortcuts } from '../editor/shortcuts'
import { SidePanel } from '../editor/SidePanel'
import { StatusBar } from '../editor/StatusBar'
import { Toolbar } from '../editor/Toolbar'
import { ExportDialog } from '../export/ExportDialog'
import { Search } from '../explore/Search'
import { SaveIndicator } from './SaveIndicator'
import { TextField } from '../ui/fields'
import { Icon } from '../ui/icons'

export function EditorPage({ projectId }: { projectId: string }) {
  const [error, setError] = useState<string | null>(null)
  const loaded = useDocument((s) => s.history !== null)

  useEffect(() => {
    setError(null)
    openProject(projectId).catch((e: unknown) => setError(String(e)))
    return closeProject
  }, [projectId])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  if (error) {
    return (
      <main className="home">
        <p className="error">{error}</p>
        <a href="#/">Back to projects</a>
      </main>
    )
  }
  if (!loaded) return <main className="home muted">Loading…</main>
  return <Editor />
}

function Editor() {
  const name = useDocument((s) => s.history?.present.name ?? '')
  const apply = useDocument((s) => s.apply)
  const canUndo = useDocument((s) => (s.history?.past.length ?? 0) > 0)
  const canRedo = useDocument((s) => (s.history?.future.length ?? 0) > 0)
  const mode = useEditor((s) => s.mode)
  const [exporting, setExporting] = useState(false)
  useShortcuts()

  return (
    <div className="editor">
      <header className="topbar">
        <div className="topbar-side">
          <a href="#/" className="icon" aria-label="Back to projects" title="All projects">
            <Icon name="back" />
          </a>
          <TextField
            className="title-input"
            aria-label="Project name"
            value={name}
            maxLength={200}
            onCommit={(value, gesture) => apply((d) => void (d.name = value), gesture)}
          />
        </div>
        <ModeSwitch />
        <div className="topbar-side end">
          <Search />
          <button className="icon" aria-label="Undo" title="Undo (⌘Z)" disabled={!canUndo} onClick={() => useDocument.getState().undo()}>
            <Icon name="undo" />
          </button>
          <button className="icon" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={() => useDocument.getState().redo()}>
            <Icon name="redo" />
          </button>
          <SaveIndicator />
          <a href="#/credits" target="_blank" rel="noreferrer" className="quiet">
            Credits
          </a>
          <button className="primary" onClick={() => setExporting(true)}>
            Export
          </button>
        </div>
      </header>
      <div className="workspace">
        <div className="stage">
          {mode === 'edit' && <Toolbar />}
          <Canvas />
          <StatusBar />
        </div>
        <SidePanel />
      </div>
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  )
}

function ModeSwitch() {
  const mode = useEditor((s) => s.mode)
  const set = (next: Mode) => {
    useEditor.getState().setMode(next)
    useExplore.getState().setPicking(null)
  }
  return (
    <div className="segmented mode-switch" role="group" aria-label="Mode">
      {(['edit', 'explore'] as const).map((m) => (
        <button key={m} aria-pressed={mode === m} className={mode === m ? 'active' : ''} onClick={() => set(m)}>
          {m === 'edit' ? 'Edit' : 'Explore'}
        </button>
      ))}
    </div>
  )
}
