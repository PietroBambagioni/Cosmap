import { addElement } from '../model/commands'
import { newLink } from '../model/factory'
import type { MapDoc, WorldRef } from '../model/types'
import { useDocument } from '../store/document'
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

/** The usable layer named for `tool`, if the map has one. */
export function preferredLayerId(map: MapDoc | undefined, tool: Tool): string | null {
  const preferred = PREFERRED_LAYER[tool]
  return (preferred && map?.layers.find((l) => l.name === preferred && l.visible && !l.locked)?.id) || null
}

export function chooseTool(tool: Tool, map: MapDoc | undefined): void {
  const editor = useEditor.getState()
  editor.setTool(tool)
  const layerId = preferredLayerId(map, tool)
  if (layerId) editor.setActiveLayer(layerId)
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

/** Those of `ids` that lie on usable layers of `map`: what a drag or a nudge may move. */
export function editableIds(map: MapDoc, ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  return map.elements.filter((e) => wanted.has(e.id) && isEditable(map, e.layerId)).map((e) => e.id)
}

/** Link world `sourceId` of `map` to `target`, as the link tool does: the link is kept in `map` and selected. Its id. */
export function linkWorlds(map: MapDoc, layerId: string, sourceId: string, target: WorldRef): string {
  const link = newLink(layerId, map.id, sourceId, target.worldId)
  link.target = target
  useDocument.getState().apply((d) => addElement(d, map.id, link))
  useEditor.getState().select([link.id])
  return link.id
}
