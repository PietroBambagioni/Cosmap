import { Fragment, memo, useContext, useMemo } from 'react'
import { crossing } from '../model/frame'
import { circlePolygon, circleRect } from '../model/geometry'
import { crossLinkCourses } from '../model/linkCourse'
import { linkNodes } from '../model/linkPath'
import { getMap } from '../model/selectors'
import { resolveTextLook, resolveWorldLook, type StyleContext } from '../model/styles'
import type { Group, MapDoc, MapElement, PathNode, ProjectDoc, TextLabel, TextLook, World } from '../model/types'
import { isShown } from '../model/visibility'
import { mapExits } from '../model/exits'
import { CrossLink } from './CrossLink'
import { FilledShape } from './FilledShape'
import { FrameRing } from './FrameRing'
import { GroupShape } from './GroupShape'
import { DefPrefix, useDefId } from './ids'
import { LinkPaths } from './linkPaths'
import { LinkShape } from './LinkShape'
import { Motion } from './motion'
import { ImageShape } from './ImageShape'
import { OrnamentShape } from './OrnamentShape'
import { RegionShape } from './RegionShape'
import { TextOnPlacement, TextShape } from './TextShape'
import { WorldLabel, WorldShape } from './WorldShape'

interface Props {
  doc: ProjectDoc
  map: MapDoc
  zoom: number
  ignoreZoom: boolean
  /** Draw a world's submap within it once it is large enough on screen. */
  previews?: boolean
  /** Drawn within the world that opens it: without its frame, its ways out and previews of its own. */
  nested?: boolean
  /** Worlds whose labels show however small they are on screen (what is selected). */
  keepLabels?: readonly string[]
  /** Only the labels of worlds, groups and text, nothing to hit: drawn again over what is laid on the map, to stay readable. */
  labelsOnly?: boolean
}

const NO_MEMBERS: World[] = []
const NO_IDS: readonly string[] = []

/** On-screen font size (px) under which a world's label can't be read: the canvas hides it (see index.css). */
const MIN_LABEL_PX = 8

/** On-screen radius (px) of a world at which its submap starts to show within it, and is fully shown. */
const PREVIEW_FROM = 100
const PREVIEW_FULL = 200

/** Every visible element of a map, layer by layer, in world coordinates. */
export const MapView = memo(function MapView({ doc, map, zoom, ignoreZoom, previews = false, nested = false, keepLabels = NO_IDS, labelsOnly = false }: Props) {
  const ctx: StyleContext = useMemo(() => ({ styles: doc.styles, defaults: doc.defaults }), [doc.styles, doc.defaults])
  const defPrefix = useContext(DefPrefix)
  const keep = useMemo(() => new Set(keepLabels), [keepLabels])
  // the font size of world labels by text style (an unknown style is the first one, as for none): many worlds, few styles
  const labelSizes = useMemo(() => new Map([null, ...ctx.styles.text.map((s) => s.id)].map((id) => [id, resolveTextLook(ctx, id).fontSize])), [ctx])
  const smallLabel = (world: World) => (labelSizes.get(world.label.textStyleId) ?? labelSizes.get(null)!) * zoom < MIN_LABEL_PX && !keep.has(world.id)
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
    // links to other maps that text here follows: they have no course among this map's worlds
    const followedAcross = new Set<string>()
    for (const e of map.elements) {
      const placement = e.kind === 'text' ? e.placement : e.kind === 'group' ? e.label.placement : null
      if (placement?.type === 'link' && !linkPaths.has(placement.linkId)) followedAcross.add(placement.linkId)
    }
    return { groups, worlds, members, byLayer, linkPaths, followedAcross }
  }, [map.elements])
  const linkPaths = useMemo(
    () => (index.followedAcross.size === 0 ? index.linkPaths : new Map([...index.linkPaths, ...crossLinkCourses(doc, map, index.followedAcross)])),
    [doc, map, index],
  )

  const crossings = useMemo(
    () =>
      nested || labelsOnly
        ? []
        : mapExits(doc, map).flatMap((exit) => {
            const c = crossing(doc, map, exit)
            return c ? [{ exit, crossing: c }] : []
          }),
    [doc, map, nested, labelsOnly],
  )
  const frame = useMemo(() => (nested || labelsOnly ? null : frameOf(doc, map, ctx)), [doc, map, ctx, nested, labelsOnly])
  const doorAngles = useMemo(() => crossings.flatMap((c) => (c.crossing.kind === 'door' ? [Math.atan2(c.crossing.normal.y, c.crossing.normal.x)] : [])), [crossings])

  const render = (e: MapElement) => {
    switch (e.kind) {
      case 'world': {
        const shape = <WorldShape key={e.id} world={e} group={e.groupId ? index.groups.get(e.groupId) : undefined} ctx={ctx} smallLabel={smallLabel(e)} />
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

  const renderLabel = (e: MapElement) => {
    switch (e.kind) {
      case 'world':
        return e.label.visible && e.name ? <WorldLabel key={e.id} world={e} ctx={ctx} small={smallLabel(e)} /> : null
      case 'group':
        return e.label.visible && e.name ? <LabelText key={e.id} id={e.id} text={e.name} ctx={ctx} styleId={e.label.textStyleId} placement={e.label.placement} /> : null
      case 'text':
        return <LabelText key={e.id} id={e.id} text={e.text} ctx={ctx} styleId={e.styleId} overrides={e.overrides} placement={e.placement} />
      default:
        return null
    }
  }

  if (labelsOnly) {
    return (
      // ids of its own, for the paths text follows
      <DefPrefix.Provider value={`${defPrefix}-labels`}>
        <LinkPaths.Provider value={linkPaths}>
          <g className="map-labels" pointerEvents="none" aria-hidden="true">
            {map.layers.map((layer) => (layer.visible ? (index.byLayer.get(layer.id) ?? []).filter((e) => isShown(layer, e, zoom, ignoreZoom)).map(renderLabel) : null))}
          </g>
        </LinkPaths.Provider>
      </DefPrefix.Provider>
    )
  }

  return (
    <LinkPaths.Provider value={linkPaths}>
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

/** A group's label or a text element, as the labels pass draws it: the text alone. */
function LabelText({ id, text, ctx, styleId, overrides, placement }: { id: string; text: string; ctx: StyleContext; styleId: string | null; overrides?: TextLook; placement: TextLabel['placement'] }) {
  const look = useMemo(() => resolveTextLook(ctx, styleId, overrides), [ctx, styleId, overrides])
  return <TextOnPlacement id={id} text={text} look={look} placement={placement} />
}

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
        {/* a preview is drawn still */}
        <Motion.Provider value={null}>
          <MapView doc={doc} map={submap} zoom={zoom * k} ignoreZoom={ignoreZoom} nested />
        </Motion.Provider>
      </g>
    </g>
  )
})

function isLocalShown(map: MapDoc, world: World, zoom: number, ignoreZoom: boolean): boolean {
  const layer = map.layers.find((l) => l.id === world.layerId)
  return layer !== undefined && layer.visible && isShown(layer, world, zoom, ignoreZoom)
}
