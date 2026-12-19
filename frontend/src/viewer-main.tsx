import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './render/viewerFonts'
import { useDocument } from './store/document'
import { useEditor } from './store/editor'
import { readEmbeddedProject } from './viewer/loadProject'
import { Viewer } from './viewer/Viewer'

const root = document.getElementById('root')
if (!root) throw new Error('missing #root element')

const loaded = readEmbeddedProject(document.getElementById('project')?.textContent)
if (loaded.ok) {
  useDocument.getState().load(loaded.doc)
  useEditor.getState().reset(loaded.doc.rootMapId)
  useEditor.getState().setMode('explore')
  document.title = loaded.doc.name
}

createRoot(root).render(
  <StrictMode>
    {loaded.ok ? (
      <Viewer />
    ) : (
      <main className="project-list">
        <p className="error">{loaded.error}</p>
      </main>
    )}
  </StrictMode>,
)
