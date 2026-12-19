import { formatAmount as fmt, normalizeWeights } from '../model/routes'
import type { ProjectDoc, World } from '../model/types'
import { useDoc } from '../store/document'
import { useExplore, type RoutePick } from '../store/explore'
import { Checkbox, NumberField } from '../ui/fields'
import { goToMap } from './navigation'
import { reachMetric, routeFind, useReachResult, useRouteResult } from './useRouteResult'

function allWorlds(doc: ProjectDoc): { world: World; mapName: string }[] {
  return doc.maps.flatMap((m) => m.elements.filter((e): e is World => e.kind === 'world').map((world) => ({ world, mapName: m.name })))
}

const PICK_LABEL: Record<RoutePick, string> = {
  start: 'Pick the start on the map',
  end: 'Pick the end on the map',
  via: 'Pick a stop on the map',
  avoid: 'Pick a world to avoid on the map',
}

export function RoutePanel() {
  const doc = useDoc()
  const settings = useExplore((s) => s.route)
  const explore = useExplore.getState()
  const result = useRouteResult()
  const reach = useReachResult()
  const find = routeFind(doc, settings.find)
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

  const worldSelect = (label: string, value: string | null, onChange: (worldId: string | null) => void) => (
    <label className="field spacer">
      <span>{label}</span>
      <select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Choose a world…</option>
        {worlds.map(({ world, mapName }) => (
          <option key={world.id} value={world.id}>
            {world.name || 'Unnamed world'}
            {doc.maps.length > 1 ? ` (${mapName})` : ''}
          </option>
        ))}
      </select>
    </label>
  )

  const pickButton = (pick: RoutePick) => (
    <button
      className={settings.picking === pick ? 'active align-end' : 'align-end'}
      aria-label={PICK_LABEL[pick]}
      aria-pressed={settings.picking === pick}
      onClick={() => explore.setPicking(settings.picking === pick ? null : pick)}
    >
      {settings.picking === pick ? 'Click a world…' : 'Pick on map'}
    </button>
  )

  const startRow = (
    <div className="row route-end">
      {worldSelect('From', settings.startId, (id) => explore.setRouteEnd('start', id))}
      {pickButton('start')}
    </div>
  )

  const avoidSet = (
    <fieldset className="paint">
      <legend>Keep away from</legend>
      {settings.avoid.length > 0 && (
        <ul className="route-avoid">
          {settings.avoid.map((id) => (
            <li key={id}>
              {names.get(id) ?? id}
              <button className="link" aria-label={`Stop avoiding ${names.get(id) ?? id}`} onClick={() => explore.setAvoided(id, false)}>
                remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row route-end">
        {worldSelect('Avoid', null, (id) => id && explore.setAvoided(id, true))}
        {pickButton('avoid')}
      </div>
    </fieldset>
  )

  const heldSet = doc.requirements.length > 0 && (
    <fieldset className="paint">
      <legend>The traveller holds</legend>
      {doc.requirements.map((r) => (
        <Checkbox key={r.id} label={r.name} checked={settings.held.includes(r.id)} onChange={(v) => explore.setHeld(r.id, v)} />
      ))}
    </fieldset>
  )

  const findSwitch = doc.metrics.length > 0 && (
    <div className="row segmented" role="group" aria-label="Find">
      {(['route', 'reach'] as const).map((f) => (
        <button key={f} className={find === f ? 'active' : ''} aria-pressed={find === f} onClick={() => explore.setFind(f)}>
          {f}
        </button>
      ))}
    </div>
  )

  if (find === 'reach') {
    const metric = reachMetric(doc, settings.reachMetricId)!
    return (
      <div className="route-panel">
        {findSwitch}
        {startRow}
        <div className="row route-end">
          <NumberField label="Within" value={settings.budget} min={0} nullable placeholder="How far" onCommit={(v) => explore.setBudget(v)} />
          {doc.metrics.length > 1 ? (
            <label className="field">
              <span>Of</span>
              <select aria-label="Measured in" value={metric.id} onChange={(e) => explore.setReachMetric(e.target.value)}>
                {doc.metrics.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.unit || m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="align-end reach-unit">{metric.unit}</span>
          )}
        </div>
        {avoidSet}
        {heldSet}
        <section aria-label="Reach" className="route-result">
          {reach === undefined ? (
            <p className="muted">Choose where to start and how far the traveller can go.</p>
          ) : reach.reached.length === 0 ? (
            <p className="muted">Nothing is that close.</p>
          ) : (
            <>
              <p className="totals">
                {reach.reached.length} {reach.reached.length === 1 ? 'world' : 'worlds'} within {fmt(reach.budget)} {reach.metric.unit}
              </p>
              <ol className="reach-list">
                {reach.reached.map((r) => (
                  <li key={r.worldId}>
                    <button className="link" onClick={() => goToMap(r.mapId, r.worldId)}>
                      {names.get(r.worldId)}
                    </button>
                    <span className="muted">
                      {' '}
                      {fmt(r.total)} {reach.metric.unit}
                      {doc.maps.length > 1 ? ` · ${mapName(r.mapId)}` : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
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
      {findSwitch}
      {startRow}
      {settings.via.map((id, i) => (
        <div key={i} className="row route-end">
          {worldSelect(`Stop ${i + 1}`, id, (next) => (next ? explore.setVia(i, next) : explore.removeVia(i)))}
          <button className="align-end" aria-label={`Remove stop ${i + 1}`} onClick={() => explore.removeVia(i)}>
            Remove
          </button>
        </div>
      ))}
      <div className="row route-end">
        {worldSelect('Add a stop', null, (id) => id && explore.addVia(id))}
        {pickButton('via')}
      </div>
      <div className="row route-end">
        {worldSelect('To', settings.endId, (id) => explore.setRouteEnd('end', id))}
        {pickButton('end')}
      </div>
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
      {avoidSet}
      {heldSet}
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
                  {leg.steps.map((step, j) => (
                    // a route through stops can come back to a world
                    <li key={`${step.worldId}-${j}`}>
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
