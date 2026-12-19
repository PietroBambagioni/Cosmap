/** Links that leave a map: between one of its worlds and a world of any other map. */
import type { Link, MapDoc, ProjectDoc, World } from './types'

export interface Exit {
  link: Link
  /** The end of the link in the map being drawn. */
  local: World
  otherMapId: string
  otherWorldId: string
  otherName: string
  /** Direction of the stub, degrees clockwise from +x. */
  angle: number
}

/** Default stub directions fan out from up-right, so several exits of one world don't overlap. */
export function exitAngle(link: Link, localEnd: 'source' | 'target', index: number): number {
  const handle = localEnd === 'source' ? link.sourceHandle : link.targetHandle
  if (handle && (handle.x !== 0 || handle.y !== 0)) return (Math.atan2(handle.y, handle.x) * 180) / Math.PI
  return -60 + 40 * (index % 5)
}

/** Links between a world of this map and one in another map, wherever they are stored. */
export function mapExits(doc: ProjectDoc, map: MapDoc): Exit[] {
  const worlds = new Map<string, World>()
  for (const m of doc.maps) for (const e of m.elements) if (e.kind === 'world') worlds.set(e.id, e)
  const out: Exit[] = []
  const perWorld = new Map<string, number>()
  const links = doc.maps.flatMap((m) => m.elements).filter((e) => e.kind === 'link')
  links.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  for (const link of links) {
    const sourceHere = link.source.mapId === map.id
    if (sourceHere === (link.target.mapId === map.id)) continue
    const [here, there] = sourceHere ? [link.source, link.target] : [link.target, link.source]
    const local = worlds.get(here.worldId)
    const other = worlds.get(there.worldId)
    if (!local || !other) continue
    const index = perWorld.get(local.id) ?? 0
    perWorld.set(local.id, index + 1)
    out.push({
      link,
      local,
      otherMapId: there.mapId,
      otherWorldId: other.id,
      otherName: other.name,
      angle: exitAngle(link, sourceHere ? 'source' : 'target', index),
    })
  }
  return out
}
