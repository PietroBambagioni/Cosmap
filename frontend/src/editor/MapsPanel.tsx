import { goToMap } from '../explore/navigation'
import { findElement, mapTree } from '../model/selectors'
import { useDoc, useDocument } from '../store/document'
import { useEditor } from '../store/editor'
import { TextField } from '../ui/fields'

/** Every map of the project as a tree: what opens each, how much it holds; open one, rename it. */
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
      <ul role="tree" aria-label="Maps">
        {mapTree(doc).map(({ map, depth }) => {
          const opener = map.parent ? findElement(doc, map.parent.elementId)?.element : undefined
          const openerName = opener?.kind === 'world' || opener?.kind === 'group' ? opener.name || 'an unnamed element' : null
          return (
            <li key={map.id} role="treeitem" aria-level={depth + 1} aria-current={map.id === current ? 'page' : undefined} style={{ paddingLeft: 8 + depth * 16 }}>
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
    </div>
  )
}
