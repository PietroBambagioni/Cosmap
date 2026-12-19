import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { partAt } from '../../model/emblem'
import { circlePolygon, distance, pathData } from '../../model/geometry'
import { newId } from '../../model/ids'
import type { EmblemPart, PathNode, Point } from '../../model/types'
import type { ResolvedWorldLook } from '../../model/styles'
import { EmblemParts } from '../../render/EmblemShape'
import { FilledShape } from '../../render/FilledShape'

/** Preview size in pixels and how much of the unit circle it shows. */
const SIZE = 380
const EXTENT = 1.25
const PX = (2 * EXTENT) / SIZE // unit-circle units per pixel

type Drag =
  | { type: 'move'; gesture: string; id: string; last: Point }
  | { type: 'scale'; gesture: string; id: string }
  | { type: 'rotate'; gesture: string; id: string }
  | { type: 'pen'; index: number }

interface Props {
  parts: EmblemPart[]
  look: ResolvedWorldLook
  radius: number
  selected: string | null
  onSelect: (id: string | null) => void
  onEditPart: (id: string, edit: (part: EmblemPart) => void, gesture: string) => void
  /** Nodes being drawn, or null when not drawing. */
  pen: PathNode[] | null
  onPen: (nodes: PathNode[]) => void
  onClosePen: () => void
}

const deg = (rad: number) => (rad * 180) / Math.PI

/** Emblem preview inside the world circle: drag parts, scale and rotate the selected one, draw paths. */
export function EmblemCanvas({ parts, look, radius, selected, onSelect, onEditPart, pen, onPen, onClosePen }: Props) {
  const space = useRef<SVGGElement>(null)
  const drag = useRef<Drag | null>(null)
  const outline = useMemo(() => circlePolygon({ x: 0, y: 0 }, radius), [radius])

  /** Pointer position in unit-circle coordinates. */
  const toUnit = (e: { clientX: number; clientY: number }): Point => {
    const ctm = space.current?.getScreenCTM()
    if (!ctm) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  const part = parts.find((p) => p.id === selected)

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const p = toUnit(e)
    const target = e.target as Element
    if (pen) {
      const first = pen[0]
      if (first && pen.length >= 3 && distance(first, p) < 8 * PX) {
        onClosePen()
        return
      }
      onPen([...pen, { x: p.x, y: p.y, handleIn: null, handleOut: null }])
      drag.current = { type: 'pen', index: pen.length }
    } else {
      const handle = target.closest('[data-emblem-handle]')?.getAttribute('data-emblem-handle')
      const hitPart = target.closest('[data-part]')?.getAttribute('data-part') ?? partAt(parts, p)?.id
      const gesture = newId('g')
      if (handle && part) drag.current = { type: handle === 'scale' ? 'scale' : 'rotate', gesture, id: part.id }
      else if (hitPart) {
        onSelect(hitPart)
        drag.current = { type: 'move', gesture, id: hitPart, last: p }
      } else onSelect(null)
    }
    if (drag.current) e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const current = drag.current
    if (!current) return
    const p = toUnit(e)
    switch (current.type) {
      case 'move': {
        const dx = p.x - current.last.x
        const dy = p.y - current.last.y
        current.last = p
        onEditPart(current.id, (q) => {
          q.x += dx
          q.y += dy
        }, current.gesture)
        return
      }
      case 'scale':
        // the knob sits on the corner of the part's square: half a diagonal from its center
        onEditPart(current.id, (q) => void (q.size = Math.max(0.02, (distance(q, p) * 2) / Math.SQRT2)), current.gesture)
        return
      case 'rotate':
        onEditPart(current.id, (q) => {
          const angle = deg(Math.atan2(p.x - q.x, -(p.y - q.y)))
          q.rotation = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle * 10) / 10
        }, current.gesture)
        return
      case 'pen': {
        if (!pen) return
        const node = pen[current.index]
        if (!node) return
        const out = { x: p.x - node.x, y: p.y - node.y }
        const smooth = Math.hypot(out.x, out.y) > 3 * PX
        onPen(pen.map((n, i) => (i === current.index ? { ...n, handleOut: smooth ? out : null, handleIn: smooth ? { x: -out.x, y: -out.y } : null } : n)))
        return
      }
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  return (
    <svg
      className={`emblem-canvas${pen ? ' drawing' : ''}`}
      data-testid="emblem-canvas"
      width={SIZE}
      height={SIZE}
      viewBox={`${-EXTENT * radius} ${-EXTENT * radius} ${2 * EXTENT * radius} ${2 * EXTENT * radius}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <FilledShape
        id="emblem-editor-fill"
        fill={look.fill}
        area={{ x: -radius, y: -radius, w: 2 * radius, h: 2 * radius }}
        outline={outline}
        shape={(paint, filter) => <circle r={radius} fill={paint} filter={filter} />}
      />
      <g ref={space} transform={`scale(${radius})`}>
        <EmblemParts emblem={{ parts }} tint={look.accent} />
        <circle r={1} fill="none" className="emblem-rim" strokeWidth={PX} />
        {part && !pen && <PartHandles part={part} />}
        {pen && <PenNodes nodes={pen} />}
      </g>
    </svg>
  )
}

function PartHandles({ part }: { part: EmblemPart }) {
  const half = part.size / 2
  const knob = 5 * PX
  return (
    <g transform={`translate(${part.x} ${part.y}) rotate(${part.rotation})`}>
      <rect className="emblem-box" x={-half} y={-half} width={part.size} height={part.size} strokeWidth={PX} strokeDasharray={`${4 * PX} ${3 * PX}`} />
      <line className="handle-arm" x1={0} y1={-half} x2={0} y2={-half - 22 * PX} strokeWidth={PX} />
      <circle className="handle knob" data-emblem-handle="rotate" cx={0} cy={-half - 22 * PX} r={knob} strokeWidth={1.5 * PX} />
      <rect className="handle" data-emblem-handle="scale" x={half - knob} y={half - knob} width={2 * knob} height={2 * knob} strokeWidth={1.5 * PX} />
    </g>
  )
}

function PenNodes({ nodes }: { nodes: PathNode[] }) {
  const first = nodes[0]
  if (!first) return null
  return (
    <g pointerEvents="none">
      <path className="pen-path" d={pathData(nodes, false)} strokeWidth={1.5 * PX} />
      {nodes.map((n, i) => {
        const r = (i === 0 ? 6 : 4) * PX
        return <rect key={i} className="handle" x={n.x - r} y={n.y - r} width={2 * r} height={2 * r} strokeWidth={1.5 * PX} />
      })}
    </g>
  )
}
