import { Fragment, memo, useMemo } from 'react'
import { crossing } from '../model/frame'
import { circlePolygon, circleRect } from '../model/geometry'
import { linkNodes } from '../model/linkPath'
import { getMap } from '../model/selectors'
import { resolveWorldLook, type StyleContext } from '../model/styles'
import type { Group, MapDoc, MapElement, PathNode, ProjectDoc, World } from '../model/types'
import { isShown } from '../model/visibility'
import { mapExits } from '../model/exits'
import { CrossLink } from './CrossLink'
import { FilledShape } from './FilledShape'
import { FrameRing } from './FrameRing'
import { GroupShape } from './GroupShape'
import { useDefId } from './ids'
import { LinkPaths } from './linkPaths'
import { LinkShape } from './LinkShape'
import { ImageShape } from './ImageShape'
import { OrnamentShape } from './OrnamentShape'
import { RegionShape } from './RegionShape'
import { TextShape } from './TextShape'
import { WorldShape } from './WorldShape'

interface Props {
  doc: ProjectDoc
  map: MapDoc
  zoom: number
  ignoreZoom: boolean
  /** Draw a world's submap within it once it is large enough on screen. */
  previews?: boolean
  /** Drawn within the world that opens it: without its frame, its ways out and previews of its own. */
  nested?: boolean
}

const NO_MEMBERS: World[] = []

/** On-screen radius (px) of a world at which its submap starts to show within it, and is fully shown. */
const PREVIEW_FROM = 100
const PREVIEW_FULL = 200

/** Every visible element of a map, layer by layer, in world coordinates. */
export const MapView = memo(function MapView({ doc, map, zoom, ignoreZoom, previews = false, nested = false }: Props) {
  const ctx: StyleContext = useMemo(() => ({ styles: doc.styles, defaults: doc.defaults }), [doc.styles, doc.defaults])
  const index = useMemo(() => {
    const groups = new Map<string, Group>()
    const worlds = new Map<string, World>()
    const members = new Map<string, World[]>()
    const byLayer = new Map<string, MapElement[]>()
    const push = <K, V>(m: Map<K, V[]>, key: K, value: V) => {
      const list = m.get(key)
      if (list) list.push(value)
      else m.set(key, [value])
    }
    for (const e of map.elements) {
      push(byLayer, e.layerId, e)
      if (e.kind === 'group') groups.set(e.id, e)
      else if (e.kind === 'world') {
        worlds.set(e.id, e)
        if (e.groupId) push(members, e.groupId, e)
      }
    }
    const linkPaths = new Map<string, PathNode[]>()
    for (const e of map.elements) {
      if (e.kind !== 'link') continue
      const source = worlds.get(e.source.worldId)
      const target = worlds.get(e.target.worldId)
      if (source && target) linkPaths.set(e.id, linkNodes(e, source, target))
    }
    return { groups, worlds, members, byLayer, linkPaths }
  }, [map.elements])

  const crossings = useMemo(
    () =>
      nested
        ? []
        : mapExits(doc, map).flatMap((exit) => {
            const c = crossing(doc, map, exit)
            return c ? [{ exit, crossing: c }] : []
          }),
    [doc, map, nested],
  )
  const frame = useMemo(() => (nested ? null : frameOf(doc, map, ctx)), [doc, map, ctx, nested])
  const doorAngles = useMemo(() => crossings.flatMap((c) => (c.crossing.kind === 'door' ? [Math.atan2(c.crossing.normal.y, c.crossing.normal.x)] : [])), [crossings])

  const render = (e: MapElement) => {
    switch (e.kind) {
      case 'world': {
        const shape = <WorldShape key={e.id} world={e} group={e.groupId ? index.groups.get(e.groupId) : undefined} ctx={ctx} />
        if (!previews || !e.submapId || e.radius * zoom < PREVIEW_FROM) return shape
        return (
          <Fragment key={e.id}>
            {shape}
            <SubmapPreview doc={doc} world={e} zoom={zoom} ignoreZoom={ignoreZoom} />
          </Fragment>
        )
      }
      case 'group':
        return <GroupShape key={e.id} group={e} members={index.members.get(e.id) ?? NO_MEMBERS} ctx={ctx} />
      case 'link': {
        const source = index.worlds.get(e.source.worldId)
        const target = index.worlds.get(e.target.worldId)
        return source && target ? <LinkShape key={e.id} link={e} source={source} target={target} ctx={ctx} /> : null
      }
      case 'region':
        return <RegionShape key={e.id} region={e} />
      case 'ornament':
        return <OrnamentShape key={e.id} ornament={e} />
      case 'image':
        return <ImageShape key={e.id} image={e} />
      case 'text':
        return <TextShape key={e.id} text={e} ctx={ctx} />
    }
  }

  return (
    <LinkPaths.Provider value={index.linkPaths}>
      {frame && <FrameRing {...frame} doors={doorAngles} />}
      {map.layers.map((layer) =>
        layer.visible ? (
          <g key={layer.id} data-layer={layer.id} className={layer.locked ? 'layer-locked' : undefined}>
            {(index.byLayer.get(layer.id) ?? []).filter((e) => isShown(layer, e, zoom, ignoreZoom)).map(render)}
          </g>
        ) : null,
      )}
      <g className="exits">
        {crossings
          .filter((c) => isLocalShown(map, c.exit.local, zoom, ignoreZoom))
          .map((c) => (
            <CrossLink key={c.exit.link.id} exit={c.exit} crossing={c.crossing} ctx={ctx} />
          ))}
      </g>
    </LinkPaths.Provider>
  )
})

/** The ring a submap is framed by: where it stands for its opener, named and colored after it. */
function frameOf(doc: ProjectDoc, map: MapDoc, ctx: StyleContext) {
  if (!map.parent) return null
  const parent = getMap(doc, map.parent.mapId)
  const opener = parent?.elements.find((e) => e.id === map.parent!.elementId)
  const group = opener?.kind === 'world' && opener.groupId ? parent?.elements.find((e): e is Group => e.id === opener.groupId && e.kind === 'group') : undefined
  const color =
    opener?.kind === 'world' ? resolveWorldLook(ctx, opener, group).accent : opener?.kind === 'group' ? (opener.halo?.color ?? ctx.defaults.world.accent) : ctx.defaults.world.accent
  return {
    frame: map.parent.frame,
    name: opener?.kind === 'world' || opener?.kind === 'group' ? opener.name : '',
    color: color ?? '#ffffff',
    parentId: map.parent.mapId,
    openerId: map.parent.elementId,
  }
}

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** A world's submap, drawn within it at its scale: fading in as the world grows on screen. */
const SubmapPreview = memo(function SubmapPreview({ doc, world, zoom, ignoreZoom }: { doc: ProjectDoc; world: World; zoom: number; ignoreZoom: boolean }) {
  const defId = useDefId()
  const submap = world.submapId ? getMap(doc, world.submapId) : undefined
  const frame = submap?.parent?.frame
  const area = useMemo(() => (frame ? circleRect(frame.center, frame.radius) : null), [frame])
  const outline = useMemo(() => (frame ? circlePolygon(frame.center, frame.radius) : []), [frame])
  if (!submap || !frame || !area) return null
  const k = world.radius / frame.radius
  const clipId = defId(`preview-clip-${world.id}`)
  const { x, y } = world.center
  return (
    <g className="submap-preview" pointerEvents="none" opacity={smoothstep((world.radius * zoom - PREVIEW_FROM) / (PREVIEW_FULL - PREVIEW_FROM))} clipPath={`url(#${clipId})`}>
      <defs>
        <clipPath id={clipId}>
          <circle cx={x} cy={y} r={world.radius} />
        </clipPath>
      </defs>
      <g transform={`translate(${x} ${y}) scale(${k}) translate(${-frame.center.x} ${-frame.center.y})`}>
        <FilledShape
          id={defId(`preview-background-${submap.id}`)}
          fill={submap.background}
          area={area}
          outline={outline}
          shape={(paint, filter) => <circle cx={frame.center.x} cy={frame.center.y} r={frame.radius} fill={paint} filter={filter} />}
        />
        <MapView doc={doc} map={submap} zoom={zoom * k} ignoreZoom={ignoreZoom} nested />
      </g>
    </g>
  )
})

function isLocalShown(map: MapDoc, world: World, zoom: number, ignoreZoom: boolean): boolean {
  const layer = map.layers.find((l) => l.id === world.layerId)
  return layer !== undefined && layer.visible && isShown(layer, world, zoom, ignoreZoom)
}
