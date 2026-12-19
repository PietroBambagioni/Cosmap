import { useLayoutEffect, useState } from 'react'
import { pointAt, segments } from '../model/bezier'
import { add, pathData, type Rect } from '../model/geometry'
import type { Ornament, PathNode, Point } from '../model/types'
import { followsArc, polar } from '../model/motifs'
import { useFontsVersion } from '../render/text'

const knob = (key: string, p: Point, px: number, attrs: Record<string, string | number>, className = 'handle knob') => (
  <circle key={key} className={className} cx={p.x} cy={p.y} r={4 * px} strokeWidth={1.5 * px} {...attrs} />
)

const arm = (key: string, a: Point, b: Point, px: number) => <line key={key} className="handle-arm" x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={px} />

/** Node, handle and mid-segment knobs of a free path. */
export function PathHandles({ id, nodes, closed, px }: { id: string; nodes: readonly PathNode[]; closed: boolean; px: number }) {
  return (
    <g data-path={id}>
      <path className="selection-path" d={pathData(nodes, closed)} strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} />
      {segments(nodes, closed).map((seg, i) => knob(`mid-${i}`, pointAt(seg, 0.5), px, { 'data-handle': 'node-mid', 'data-index': i }, 'handle mid'))}
      {nodes.map((node, i) => (
        <g key={`node-${i}`}>
          {node.handleIn && [arm('ia', node, add(node, node.handleIn), px), knob('ik', add(node, node.handleIn), px, { 'data-handle': 'node-in', 'data-index': i })]}
          {node.handleOut && [arm('oa', node, add(node, node.handleOut), px), knob('ok', add(node, node.handleOut), px, { 'data-handle': 'node-out', 'data-index': i })]}
          <rect
            className="handle"
            data-handle="node"
            data-index={i}
            x={node.x - 4.5 * px}
            y={node.y - 4.5 * px}
            width={9 * px}
            height={9 * px}
            strokeWidth={1.5 * px}
          />
        </g>
      ))}
    </g>
  )
}

/** Radius knob mid-arc, and a knob at each end of the arc. */
export function OrnamentHandles({ ornament, px }: { ornament: Ornament; px: number }) {
  const { id, center, radius, startAngle, endAngle } = ornament
  // star and moon are whole figures: their arc does nothing
  const arc = followsArc(ornament.motif)
  return (
    <g>
      {knob('radius', polar(center, radius, (startAngle + endAngle) / 2), px, { 'data-handle': 'ornament-radius', 'data-target': id }, 'handle')}
      {arc && knob('start', polar(center, radius, startAngle), px, { 'data-handle': 'ornament-start', 'data-target': id })}
      {arc && knob('end', polar(center, radius, endAngle), px, { 'data-handle': 'ornament-end', 'data-target': id }, 'handle knob end-knob')}
    </g>
  )
}

/** The path being drawn by the pen tool; the first node is larger, click it to close the region. */
export function PenPreview({ nodes, px }: { nodes: readonly PathNode[]; px: number }) {
  const first = nodes[0]
  if (!first) return null
  const last = nodes.at(-1)!
  return (
    <g className="pen-preview" pointerEvents="none">
      <path className="selection-path" d={pathData(nodes, false)} strokeWidth={1.5 * px} />
      {nodes.length >= 3 && <line className="link-preview" x1={last.x} y1={last.y} x2={first.x} y2={first.y} strokeWidth={px} strokeDasharray={`${4 * px} ${4 * px}`} />}
      {nodes.map((n, i) => (
        <rect key={i} className="handle" x={n.x - (i === 0 ? 6 : 4) * px} y={n.y - (i === 0 ? 6 : 4) * px} width={(i === 0 ? 12 : 8) * px} height={(i === 0 ? 12 : 8) * px} strokeWidth={1.5 * px} />
      ))}
    </g>
  )
}

/** A selection box for an element whose size only the DOM knows (text). */
export function MeasuredBox({ id, px, deps }: { id: string; px: number; deps: unknown }) {
  const [box, setBox] = useState<Rect | null>(null)
  const fonts = useFontsVersion()
  useLayoutEffect(() => {
    const el = document.querySelector(`[data-testid="canvas"] [data-id="${CSS.escape(id)}"]`)
    if (!(el instanceof SVGGraphicsElement)) return setBox(null)
    const b = el.getBBox()
    setBox({ x: b.x, y: b.y, w: b.width, h: b.height })
  }, [id, deps, fonts])
  if (!box) return null
  const pad = 4 * px
  return (
    <rect
      className="selection-box"
      x={box.x - pad}
      y={box.y - pad}
      width={box.w + 2 * pad}
      height={box.h + 2 * pad}
      strokeWidth={px}
      strokeDasharray={`${4 * px} ${3 * px}`}
    />
  )
}
