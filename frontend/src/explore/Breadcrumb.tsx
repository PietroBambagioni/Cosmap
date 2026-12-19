import { mapTrail } from '../model/selectors'
import { useDoc } from '../store/document'
import { useEditor } from '../store/editor'
import { goToMap } from './navigation'

/** The chain of maps from the root to the one shown; each step leads back up. */
export function Breadcrumb() {
  const doc = useDoc()
  const mapId = useEditor((s) => s.mapId)
  const trail = mapTrail(doc, mapId)
  if (trail.length < 2) return null
  return (
    <nav className="breadcrumb" aria-label="Map trail">
      {trail.map((map, i) =>
        i === trail.length - 1 ? (
          <span key={map.id} aria-current="page">
            {map.name}
          </span>
        ) : (
          <span key={map.id}>
            <button className="link" data-link-map={map.id} onClick={() => goToMap(map.id, trail[i + 1]?.parent?.elementId)}>
              {map.name}
            </button>
            <span className="muted"> › </span>
          </span>
        ),
      )}
    </nav>
  )
}
