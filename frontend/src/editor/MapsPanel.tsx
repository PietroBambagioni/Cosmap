import { goToMap } from '../explore/navigation'
import { findElement, mapTree } from '../model/selectors'
import { useDoc, useDocument } from '../store/document'
import { useEditor } from '../store/editor'
import { Section, TextField } from '../ui/fields'
import { ViewsPanel } from './ViewsPanel'

/** Every map of the project as a tree: what opens each, how much it holds; open one, rename it. Then the views kept of them. */
export function MapsPanel() {
  const doc = useDoc()
  const current = useEditor((s) => s.mapId)
  const rename = (mapId: string, name: string, gesture?: string) =>
    useDocument.getState().apply((d) => {
      const map = d.maps.find((m) => m.id === mapId)
      if (map) map.name = name
    }, gesture)
  return (
    <div className="maps-panel">
      {/* a plain list, not a tree: each map has fields of its own, and the tree's arrow keys would get in their way */}
      <ul className="map-list" aria-label="Maps">
        {mapTree(doc).map(({ map, depth }) => {
          const opener = map.parent ? findElement(doc, map.parent.elementId)?.element : undefined
          const openerName = opener?.kind === 'world' || opener?.kind === 'group' ? opener.name || 'an unnamed element' : null
          return (
            <li key={map.id} aria-level={depth + 1} aria-current={map.id === current ? 'page' : undefined} style={{ paddingLeft: 8 + depth * 16 }}>
              <div className="row">
                <TextField className="spacer" aria-label={`Name of ${map.name}`} value={map.name} maxLength={200} onCommit={(name, g) => rename(map.id, name, g)} />
                <button aria-label={`Open ${map.name}`} disabled={map.id === current} onClick={() => goToMap(map.id)}>
                  Open
                </button>
              </div>
              <div className="muted">
                {openerName ? `Inside ${openerName}` : 'The root map'} · {map.elements.length} elements
              </div>
            </li>
          )
        })}
      </ul>
      <Section title="Views">
        <ViewsPanel />
      </Section>
    </div>
  )
}
