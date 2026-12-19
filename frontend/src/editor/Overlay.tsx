import { memo } from 'react'
import { segments, pointAt } from '../model/bezier'
import { elementBounds } from '../model/bounds'
import { add, type Rect } from '../model/geometry'
import { linkNodes } from '../model/linkPath'
import type { Link, MapDoc, Point } from '../model/types'
import { useEditor } from '../store/editor'
import { MeasuredBox, OrnamentHandles, PathHandles, PenPreview } from './OverlayExtras'

interface Props {
  map: MapDoc
  selection: string[]
  zoom: number
  marquee: Rect | null
  linkPreview: { from: Point; to: Point } | null
}

/** Selection outlines, handles and previews, drawn above the map at constant screen size. */
export const Overlay = memo(function Overlay({ map, selection, zoom, marquee, linkPreview }: Props) {
  const px = 1 / zoom
  const selected = map.elements.filter((e) => selection.includes(e.id))
  const only = selected.length === 1 ? selected[0] : undefined
  const pen = useEditor((s) => s.pen)
  return (
    <g className="overlay">
      {selected.map((element) => {
        if (element.kind === 'link') return null
        if (element.kind === 'text') return <MeasuredBox key={element.id} id={element.id} px={px} deps={element} />
        const b = elementBounds(map, element)
        if (!b) return null
        const pad = 4 * px
        return (
          <rect
            key={element.id}
            className="selection-box"
            x={b.x - pad}
            y={b.y - pad}
            width={b.w + 2 * pad}
            height={b.h + 2 * pad}
            strokeWidth={px}
            strokeDasharray={`${4 * px} ${3 * px}`}
          />
        )
      })}
      {selected
        .filter((e): e is Link => e.kind === 'link')
        .map((link) => (
          <LinkOutline key={link.id} map={map} link={link} px={px} />
        ))}
      {only?.kind === 'world' && (
        <circle
          className="handle"
          data-handle="radius"
          data-target={only.id}
          cx={only.center.x + only.radius}
          cy={only.center.y}
          r={5 * px}
          strokeWidth={1.5 * px}
        />
      )}
      {only?.kind === 'link' && <LinkHandles map={map} link={only} px={px} />}
      {only?.kind === 'region' && <PathHandles id={only.id} nodes={only.nodes} closed px={px} />}
      {only?.kind === 'text' && only.placement.type === 'path' && <PathHandles id={only.id} nodes={only.placement.nodes} closed={false} px={px} />}
      {only?.kind === 'group' && only.label.placement.type === 'path' && (
        <PathHandles id={only.id} nodes={only.label.placement.nodes} closed={false} px={px} />
      )}
      {only?.kind === 'ornament' && <OrnamentHandles ornament={only} px={px} />}
      {selected.length === 0 && map.parent && (
        <circle
          className="handle"
          data-handle="frame-radius"
          cx={map.parent.frame.center.x + map.parent.frame.radius * Math.SQRT1_2}
          cy={map.parent.frame.center.y + map.parent.frame.radius * Math.SQRT1_2}
          r={5 * px}
          strokeWidth={1.5 * px}
        >
          <title>Drag to size the frame</title>
        </circle>
      )}
      {pen && <PenPreview nodes={pen} px={px} />}
      {marquee && (
        <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} strokeWidth={px} />
      )}
      {linkPreview && (
        <line
          className="link-preview"
          x1={linkPreview.from.x}
          y1={linkPreview.from.y}
          x2={linkPreview.to.x}
          y2={linkPreview.to.y}
          strokeWidth={1.5 * px}
          strokeDasharray={`${6 * px} ${4 * px}`}
        />
      )}
    </g>
  )
})

function useLinkNodes(map: MapDoc, link: Link) {
  const source = map.elements.find((e) => e.id === link.source.worldId)
  const target = map.elements.find((e) => e.id === link.target.worldId)
  if (source?.kind !== 'world' || target?.kind !== 'world') return null
  return linkNodes(link, source, target)
}

function LinkOutline({ map, link, px }: { map: MapDoc; link: Link; px: number }) {
  const nodes = useLinkNodes(map, link)
  if (!nodes) return null
  const d = segments(nodes)
    .map((s, i) => `${i === 0 ? `M${s.a.x} ${s.a.y}` : ''} C${s.c1.x} ${s.c1.y} ${s.c2.x} ${s.c2.y} ${s.b.x} ${s.b.y}`)
    .join(' ')
  return <path className="selection-path" d={d} strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} />
}

function LinkHandles({ map, link, px }: { map: MapDoc; link: Link; px: number }) {
  const nodes = useLinkNodes(map, link)
  if (!nodes) return null
  const segs = segments(nodes)
  const first = nodes[0]!
  const last = nodes.at(-1)!
  const knob = (key: string, p: Point, attrs: Record<string, string | number>, className = 'handle knob') => (
    <circle key={key} className={className} cx={p.x} cy={p.y} r={4 * px} strokeWidth={1.5 * px} {...attrs} />
  )
  const arm = (key: string, a: Point, b: Point) => (
    <line key={key} className="handle-arm" x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={px} />
  )
  return (
    <g data-link={link.id}>
      {segs.map((seg, i) => knob(`mid-${i}`, pointAt(seg, 0.5), { 'data-handle': 'mid', 'data-index': i }, 'handle mid'))}
      {link.sourceHandle && [
        arm('sa', first, add(first, link.sourceHandle)),
        knob('st', add(first, link.sourceHandle), { 'data-handle': 'end-tangent', 'data-end': 'source' }),
      ]}
      {link.targetHandle && [
        arm('ta', last, add(last, link.targetHandle)),
        knob('tt', add(last, link.targetHandle), { 'data-handle': 'end-tangent', 'data-end': 'target' }),
      ]}
      {link.via.map((node, i) => (
        <g key={`via-${i}`}>
          {node.handleIn && [
            arm('ia', node, add(node, node.handleIn)),
            knob('ik', add(node, node.handleIn), { 'data-handle': 'via-in', 'data-index': i }),
          ]}
          {node.handleOut && [
            arm('oa', node, add(node, node.handleOut)),
            knob('ok', add(node, node.handleOut), { 'data-handle': 'via-out', 'data-index': i }),
          ]}
          <rect
            className="handle"
            data-handle="via"
            data-index={i}
            x={node.x - 4.5 * px}
            y={node.y - 4.5 * px}
            width={9 * px}
            height={9 * px}
            strokeWidth={1.5 * px}
          />
        </g>
      ))}
      {knob('end-s', first, { 'data-handle': 'end', 'data-end': 'source' }, 'handle end')}
      {knob('end-t', last, { 'data-handle': 'end', 'data-end': 'target' }, 'handle end')}
    </g>
  )
}
