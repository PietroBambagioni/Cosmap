import Markdown from 'react-markdown'
import { linkCost } from '../model/routes'
import { findElement, findWorld } from '../model/selectors'
import type { ProjectDoc } from '../model/types'
import { useDoc } from '../store/document'
import { useExplore } from '../store/explore'
import { goToMap } from './navigation'

const KIND_LABEL = { world: 'World', link: 'Link', group: 'Group', region: 'Region' } as const

function worldName(doc: ProjectDoc, id: string): string {
  return findWorld(doc, id)?.element.name || 'Unnamed world'
}

/** Markdown lore of the clicked element, with what else the map knows about it. Raw HTML is never rendered. */
export function LoreCard() {
  const doc = useDoc()
  const loreId = useExplore((s) => s.loreId)
  const found = loreId ? findElement(doc, loreId) : undefined
  const element = found?.element
  if (!element || (element.kind !== 'world' && element.kind !== 'link' && element.kind !== 'group' && element.kind !== 'region')) {
    return <p className="muted">Click a world, link, group or region to read about it.</p>
  }
  const name =
    element.kind === 'link' ? element.name || `${worldName(doc, element.source.worldId)} → ${worldName(doc, element.target.worldId)}` : element.name || 'Unnamed'
  const group = element.kind === 'world' && element.groupId ? found!.map.elements.find((e) => e.id === element.groupId) : undefined
  const submapId = element.kind === 'world' || element.kind === 'group' ? element.submapId : null
  const submap = submapId ? doc.maps.find((m) => m.id === submapId) : undefined
  return (
    <article className="lore-card" aria-label="Lore">
      <header>
        <span className="muted kind">{KIND_LABEL[element.kind]}</span>
        <h2>{name}</h2>
        {group?.kind === 'group' && <p className="muted">Part of {group.name || 'an unnamed group'}</p>}
      </header>
      {element.kind === 'link' && (
        <dl className="facts">
          <dt>Way</dt>
          <dd>
            {worldName(doc, element.source.worldId)} {element.direction === 'both' ? '⟷' : '→'} {worldName(doc, element.target.worldId)}
          </dd>
          {doc.metrics.map((m) => (
            <div key={m.id}>
              <dt>{m.name}</dt>
              <dd>
                {linkCost(element, m)} {m.unit}
                {element.costs[m.id] === undefined && <span className="muted"> (default)</span>}
              </dd>
            </div>
          ))}
          {element.requires.length > 0 && (
            <>
              <dt>Requires</dt>
              <dd>{element.requires.map((id) => doc.requirements.find((r) => r.id === id)?.name ?? id).join(', ')}</dd>
            </>
          )}
        </dl>
      )}
      {element.lore.trim() ? (
        <div className="markdown">
          <Markdown skipHtml>{element.lore}</Markdown>
        </div>
      ) : (
        <p className="muted">No lore written yet.</p>
      )}
      {submap && (
        <button className="primary" onClick={() => goToMap(submap.id)}>
          Enter {submap.name}
        </button>
      )}
    </article>
  )
}
