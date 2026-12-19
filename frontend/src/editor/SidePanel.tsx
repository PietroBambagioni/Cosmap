import { useState } from 'react'
import { ExplorePanel } from '../explore/ExplorePanel'
import { useEditor } from '../store/editor'
import { PanelFrame } from '../ui/PanelFrame'
import { Inspector } from './inspector/Inspector'
import { LayersPanel } from './LayersPanel'
import { MapsPanel } from './MapsPanel'
import { ProjectPanel } from './ProjectPanel'
import { StylesPanel } from './StylesPanel'

const TABS = ['Inspector', 'Layers', 'Maps', 'Styles', 'Project'] as const
type Tab = (typeof TABS)[number]

export function SidePanel() {
  const mode = useEditor((s) => s.mode)
  return mode === 'explore' ? <ExplorePanel /> : <EditPanel />
}

function EditPanel() {
  const [tab, setTab] = useState<Tab>('Inspector')
  return (
    <PanelFrame>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="panel-body">
        {tab === 'Inspector' && <Inspector />}
        {tab === 'Layers' && <LayersPanel />}
        {tab === 'Maps' && <MapsPanel />}
        {tab === 'Styles' && <StylesPanel />}
        {tab === 'Project' && <ProjectPanel />}
      </div>
    </PanelFrame>
  )
}
