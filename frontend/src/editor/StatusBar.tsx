import { useMemo } from 'react'
import { hasMotion } from '../model/styles'
import { useDoc } from '../store/document'
import { useEditor } from '../store/editor'
import { useExplore } from '../store/explore'
import { Icon } from '../ui/icons'
import { fitView, zoomBy } from './actions'

export function StatusBar() {
  const zoom = useEditor((s) => s.cameras[s.mapId]?.zoom ?? 1)
  const showAll = useEditor((s) => s.showAllZoomLevels)
  const mode = useEditor((s) => s.mode)
  const playing = useExplore((s) => s.playing)
  const doc = useDoc()
  // a project where nothing moves has no motion to pause
  const moves = useMemo(() => mode === 'explore' && hasMotion(doc), [mode, doc])
  return (
    <div className="statusbar">
      {mode === 'edit' && (
        <label className="field-check chip">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => useEditor.getState().setShowAllZoomLevels(e.target.checked)}
          />
          <span>Show all zoom levels</span>
        </label>
      )}
      <span className="spacer" />
      {moves && (
        <button
          className="chip icon"
          aria-label={playing ? 'Pause the motion' : 'Play the motion'}
          title={playing ? 'Pause the motion' : 'Play the motion'}
          aria-pressed={!playing}
          onClick={() => useExplore.getState().setPlaying(!playing)}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
      )}
      <div className="chip zoom-controls">
        <button className="icon" aria-label="Zoom out" title="Zoom out (⌘-, or ⌘/Ctrl + scroll)" onClick={() => zoomBy(0.8)}>
          <Icon name="minus" />
        </button>
        <span className="zoom" data-testid="zoom">
          {Math.round(zoom * 100)}%
        </span>
        <button className="icon" aria-label="Zoom in" title="Zoom in (⌘=, or ⌘/Ctrl + scroll)" onClick={() => zoomBy(1.25)}>
          <Icon name="plus" />
        </button>
        <button className="icon" aria-label="Fit map" title="Fit the map (⌘0)" onClick={fitView}>
          <Icon name="fit" />
        </button>
      </div>
    </div>
  )
}
