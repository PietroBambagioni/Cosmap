import { useExplore, type ExploreTab } from '../store/explore'
import { PanelFrame } from '../ui/PanelFrame'
import { LoreCard } from './LoreCard'
import { RoutePanel } from './RoutePanel'

const TABS: readonly ExploreTab[] = ['Lore', 'Route']

export function ExplorePanel() {
  const tab = useExplore((s) => s.tab)
  return (
    <PanelFrame>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'tab active' : 'tab'} onClick={() => useExplore.getState().setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="panel-body">{tab === 'Lore' ? <LoreCard /> : <RoutePanel />}</div>
    </PanelFrame>
  )
}
