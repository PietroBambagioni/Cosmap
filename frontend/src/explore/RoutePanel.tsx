import { normalizeWeights } from '../model/routes'
import type { ProjectDoc, World } from '../model/types'
import { useDoc } from '../store/document'
import { useExplore, type RouteEnd } from '../store/explore'
import { Checkbox } from '../ui/fields'
import { goToMap } from './navigation'
import { useRouteResult } from './useRouteResult'

function allWorlds(doc: ProjectDoc): { world: World; mapName: string }[] {
  return doc.maps.flatMap((m) => m.elements.filter((e): e is World => e.kind === 'world').map((world) => ({ world, mapName: m.name })))
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''))

export function RoutePanel() {
  const doc = useDoc()
  const settings = useExplore((s) => s.route)
  const explore = useExplore.getState()
  const result = useRouteResult()
  const worlds = allWorlds(doc)
  const names = new Map(worlds.map(({ world }) => [world.id, world.name || 'Unnamed world']))
  const weights = normalizeWeights(doc.metrics, settings.weights)
  const mapName = (id: string) => doc.maps.find((m) => m.id === id)?.name ?? id
  const linkName = (id: string | null) => {
    for (const m of doc.maps) {
      const l = m.elements.find((e) => e.id === id)
      if (l?.kind === 'link') return l.name
    }
    return ''
  }

  const endField = (end: RouteEnd, label: string) => {
    const value = end === 'start' ? settings.startId : settings.endId
    return (
      <div className="row route-end">
        <label className="field spacer">
          <span>{label}</span>
          <select aria-label={label} value={value ?? ''} onChange={(e) => explore.setRouteEnd(end, e.target.value || null)}>
            <option value="">Choose a world…</option>
            {worlds.map(({ world, mapName }) => (
              <option key={world.id} value={world.id}>
                {world.name || 'Unnamed world'}
                {doc.maps.length > 1 ? ` (${mapName})` : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          className={settings.picking === end ? 'active align-end' : 'align-end'}
          aria-pressed={settings.picking === end}
          onClick={() => explore.setPicking(settings.picking === end ? null : end)}
        >
          {settings.picking === end ? 'Click a world…' : 'Pick on map'}
        </button>
      </div>
    )
  }

  // steps grouped by consecutive map
  const legs: { mapId: string; steps: NonNullable<typeof result>['steps'] }[] = []
  for (const step of result?.steps ?? []) {
    const last = legs.at(-1)
    if (last?.mapId === step.mapId) last.steps.push(step)
    else legs.push({ mapId: step.mapId, steps: [step] })
  }

  return (
    <div className="route-panel">
      {endField('start', 'From')}
      {endField('end', 'To')}
      <button onClick={explore.swapRouteEnds} disabled={!settings.startId && !settings.endId}>
        Swap
      </button>
      {doc.metrics.length > 1 && (
        <fieldset className="paint">
          <legend>What matters</legend>
          {doc.metrics.map((m) => (
            <label key={m.id} className="field weight">
              <span>
                {m.name} <span className="muted">{Math.round(weights[m.id]! * 100)}%</span>
              </span>
              <input
                type="range"
                aria-label={`Weight of ${m.name}`}
                min={0}
                max={10}
                step={1}
                value={settings.weights[m.id] ?? 1}
                onChange={(e) => explore.setWeight(m.id, Number(e.target.value))}
              />
            </label>
          ))}
        </fieldset>
      )}
      {doc.requirements.length > 0 && (
        <fieldset className="paint">
          <legend>The traveller holds</legend>
          {doc.requirements.map((r) => (
            <Checkbox key={r.id} label={r.name} checked={settings.held.includes(r.id)} onChange={(v) => explore.setHeld(r.id, v)} />
          ))}
        </fieldset>
      )}
      <section aria-label="Route" className="route-result">
        {result === undefined ? (
          <p className="muted">Choose where to start and where to go.</p>
        ) : result === null ? (
          <p className="error">No route: no usable links lead there.</p>
        ) : (
          <>
            <p className="totals">
              {doc.metrics.map((m) => `${fmt(result.totals[m.id] ?? 0)} ${m.unit}`).join(' · ') || `${result.steps.length - 1} steps`}
            </p>
            {legs.map((leg, i) => (
              <div key={`${leg.mapId}-${i}`} className="route-leg-list">
                {doc.maps.length > 1 && (
                  <button className="link" onClick={() => goToMap(leg.mapId, leg.steps[0]?.worldId)}>
                    {mapName(leg.mapId)}
                  </button>
                )}
                <ol start={result.steps.indexOf(leg.steps[0]!) + 1}>
                  {leg.steps.map((step) => (
                    <li key={step.worldId}>
                      {names.get(step.worldId)}
                      {step.linkId && linkName(step.linkId) && <span className="muted"> via {linkName(step.linkId)}</span>}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  )
}
