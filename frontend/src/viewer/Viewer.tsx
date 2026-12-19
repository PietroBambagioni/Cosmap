import { useState } from 'react'
import { Canvas } from '../editor/Canvas'
import { useShortcuts } from '../editor/shortcuts'
import { StatusBar } from '../editor/StatusBar'
import { ExplorePanel } from '../explore/ExplorePanel'
import { Search } from '../explore/Search'
import { iconsUsed } from '../model/emblem'
import { CreditsList } from '../pages/Credits'
import { useDoc } from '../store/document'

/** The exported, read-only explorer: the map, lore and routes, nothing that edits. */
export function Viewer() {
  const doc = useDoc()
  const [credits, setCredits] = useState(false)
  useShortcuts()
  return (
    <div className="editor viewer">
      <header className="topbar">
        <h1 className="viewer-title">{doc.name}</h1>
        <div className="topbar-side end">
          <Search />
          <button className="quiet" onClick={() => setCredits(true)}>
            Credits
          </button>
        </div>
      </header>
      <div className="workspace">
        <div className="stage">
          <Canvas />
          <StatusBar />
        </div>
        <ExplorePanel />
      </div>
      {credits && <CreditsDialog onClose={() => setCredits(false)} />}
    </div>
  )
}

function CreditsDialog({ onClose }: { onClose: () => void }) {
  const doc = useDoc()
  const icons = iconsUsed(doc.maps.flatMap((m) => m.elements.flatMap((e) => (e.kind === 'world' && e.emblem ? e.emblem.parts : []))))
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal credits-dialog" role="dialog" aria-modal="true" aria-label="Credits">
        <header className="modal-header">
          <h2>Credits</h2>
          <button onClick={onClose}>Close</button>
        </header>
        <div className="modal-body">
          <CreditsList />
          {icons.length > 0 && <p className="muted">Icons used in this map: {icons.map((i) => i.replace(/^game-icons:/, '')).join(', ')}.</p>}
          <p className="muted">Made with Worldmap.</p>
        </div>
      </div>
    </div>
  )
}
