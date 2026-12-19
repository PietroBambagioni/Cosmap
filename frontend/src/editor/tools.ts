import type { MapDoc } from '../model/types'
import { useEditor, type Tool } from '../store/editor'

/** The layer each tool draws on by default, if the map has a layer with that name. */
const PREFERRED_LAYER: Partial<Record<Tool, string>> = {
  world: 'Worlds',
  link: 'Links',
  region: 'Regions',
  ornament: 'Background',
  image: 'Background',
  text: 'Labels',
}

export function chooseTool(tool: Tool, map: MapDoc | undefined): void {
  const editor = useEditor.getState()
  editor.setTool(tool)
  const preferred = PREFERRED_LAYER[tool]
  const layer = preferred ? map?.layers.find((l) => l.name === preferred && l.visible && !l.locked) : undefined
  if (layer) editor.setActiveLayer(layer.id)
}

/** Where new elements go: the active layer if usable, else the top usable layer. */
export function targetLayerId(map: MapDoc, activeLayerId: string | null): string | null {
  const usable = map.layers.filter((l) => l.visible && !l.locked)
  return usable.find((l) => l.id === activeLayerId)?.id ?? usable.at(-1)?.id ?? null
}

export function isEditable(map: MapDoc, layerId: string): boolean {
  const layer = map.layers.find((l) => l.id === layerId)
  return layer !== undefined && layer.visible && !layer.locked
}
