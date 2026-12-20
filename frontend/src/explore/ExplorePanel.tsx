import { useEffect } from 'react'
import { useDoc } from '../store/document'
import { useExplore, type ExploreTab } from '../store/explore'
import { usePanel } from '../store/panel'
import { NARROW, PanelFrame } from '../ui/PanelFrame'
import { useTabs } from '../ui/useTabs'
import { LoreCard, LoreStatus } from './LoreCard'
import { RoutePanel } from './RoutePanel'
import { TourPanel } from './TourPanel'

export function ExplorePanel() {
  const chosen = useExplore((s) => s.tab)
  // a project with no views has no tour to show
  const hasTour = useDoc().views.length > 0
  const tabs: readonly ExploreTab[] = hasTour ? ['Lore', 'Route', 'Tour'] : ['Lore', 'Route']
  const tab = tabs.includes(chosen) ? chosen : 'Lore'
  const aria = useTabs(tabs, tab, useExplore.getState().setTab)
  const loreId = useExplore((s) => s.loreId)
  // on a phone the folded sheet would hide the card that a tap on the map just opened
  useEffect(() => {
    if (loreId && matchMedia(NARROW).matches) usePanel.getState().setCollapsed(false)
  }, [loreId])
  return (
    <>
      <PanelFrame>
        <div className="tabs" {...aria.list}>
          {tabs.map((t) => (
            <button key={t} {...aria.tab(t)} className={tab === t ? 'tab active' : 'tab'}>
              {t}
            </button>
          ))}
        </div>
        <div className="panel-body" {...aria.panel}>
          {tab === 'Lore' ? <LoreCard /> : tab === 'Route' ? <RoutePanel /> : <TourPanel />}
        </div>
      </PanelFrame>
      {/* outside the panel: the card may be on a tab that isn't shown, or the panel folded away */}
      <LoreStatus />
    </>
  )
}
