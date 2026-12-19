import { getMap } from '../model/selectors'
import { useDoc } from '../store/document'
import { useEditor, type Tool } from '../store/editor'
import { Icon, type IconName } from '../ui/icons'
import { chooseTool } from './tools'

const TOOLS: { tool: Tool & IconName; label: string; key: string }[] = [
  { tool: 'select', label: 'Select', key: 'V' },
  { tool: 'pan', label: 'Pan', key: 'H' },
  { tool: 'world', label: 'World', key: 'W' },
  { tool: 'link', label: 'Link', key: 'L' },
  { tool: 'region', label: 'Region', key: 'R' },
  { tool: 'ornament', label: 'Ornament', key: 'O' },
  { tool: 'image', label: 'Image', key: 'I' },
  { tool: 'text', label: 'Text', key: 'T' },
]

export function Toolbar() {
  const doc = useDoc()
  const current = useEditor((s) => s.tool)
  const mapId = useEditor((s) => s.mapId)
  return (
    <nav className="toolbar" aria-label="Tools">
      {TOOLS.map(({ tool, label, key }) => (
        <button
          key={tool}
          className={current === tool ? 'tool active' : 'tool'}
          aria-pressed={current === tool}
          aria-label={`${label} tool`}
          data-tip={label}
          data-key={key}
          onClick={() => chooseTool(tool, getMap(doc, mapId))}
        >
          <Icon name={tool} />
        </button>
      ))}
    </nav>
  )
}
