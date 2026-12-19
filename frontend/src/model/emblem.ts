/** Emblem parts: icons, basic shapes and drawn paths, placed in unit-circle coordinates (-1..1). */
import { sample, segments } from './bezier'
import { pathData, pointsRect } from './geometry'
import { newId } from './ids'
import type { Box, ColorRef, EmblemPart, PathNode } from './types'

/** game-icons are drawn on a 512 grid. */
export const ICON_BOX: Box = { x: 0, y: 0, w: 512, h: 512 }

/** Stroke widths are in hundredths of the world radius. */
export const STROKE_UNIT = 0.01

/** The scale from the part's own coordinates to unit-circle coordinates. */
export function partScale(part: Pick<EmblemPart, 'box' | 'size'>): number {
  return part.size / Math.max(part.box.w, part.box.h)
}

/** SVG transform taking the part's own coordinates to unit-circle coordinates. */
export function partTransform(part: EmblemPart): string {
  const { box } = part
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  return `translate(${part.x} ${part.y}) rotate(${part.rotation}) scale(${partScale(part)}) translate(${-cx} ${-cy})`
}

/** Stroke width in the part's own coordinates. */
export function localStrokeWidth(part: EmblemPart): number {
  return (part.strokeWidth * STROKE_UNIT) / partScale(part)
}

export function colorOf(ref: ColorRef | null, tint: string): string {
  if (ref === null) return 'none'
  return ref === 'tint' ? tint : ref
}

/** The `d` of an Iconify body made of a single `<path d="..."/>`; null for anything else. */
export function iconPathData(body: string): string | null {
  const paths = [...body.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)]
  if (paths.length === 0 || body.replace(/<path\b[^>]*\/>/g, '').trim() !== '') return null
  return paths.map((m) => m[1]).join(' ')
}

const round = (n: number) => Math.round(n * 100) / 100

/** Basic shapes on a 100×100 box. */
export const SHAPES = {
  circle: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z',
  ring: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0ZM50 14A36 36 0 1 0 50 86A36 36 0 1 0 50 14Z',
  star: starPath(5, 50, 20),
  sun: starPath(12, 50, 34),
  diamond: 'M50 0L100 50L50 100L0 50Z',
  crescent: 'M62 2A50 50 0 1 0 62 98A40 40 0 1 1 62 2Z',
  hexagon: polygonPath(6, 50),
  triangle: polygonPath(3, 50),
} as const

export type ShapeName = keyof typeof SHAPES

function polygonPath(n: number, r: number): string {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return `${round(50 + r * Math.sin(a))} ${round(50 - r * Math.cos(a))}`
  })
  return `M${pts.join('L')}Z`
}

function starPath(points: number, outer: number, inner: number): string {
  const pts = Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner
    const a = (i / (points * 2)) * Math.PI * 2
    return `${round(50 + r * Math.sin(a))} ${round(50 - r * Math.cos(a))}`
  })
  return `M${pts.join('L')}Z`
}

const basePart = { x: 0, y: 0, rotation: 0, stroke: null, strokeWidth: 0 } as const

export function newIconPart(name: string, d: string): EmblemPart {
  return { ...basePart, id: newId('ep'), source: 'icon', icon: `game-icons:${name}`, d, box: ICON_BOX, size: 1.3, fill: 'tint' }
}

export function newShapePart(shape: ShapeName): EmblemPart {
  return { ...basePart, id: newId('ep'), source: 'drawn', icon: null, d: SHAPES[shape], box: { x: 0, y: 0, w: 100, h: 100 }, size: 0.8, fill: 'tint' }
}

/** A part from a path drawn directly in unit-circle coordinates: identity placement. */
export function newDrawnPart(nodes: readonly PathNode[], closed: boolean): EmblemPart | null {
  if (nodes.length < 2) return null
  const points = sample(segments(nodes, closed), 16).points
  const bounds = pointsRect(points)!
  // a straight line has no height (or width): give it a sliver, keeping it centred
  const w = Math.max(bounds.w, 1e-3)
  const h = Math.max(bounds.h, 1e-3)
  const box = { x: bounds.x - (w - bounds.w) / 2, y: bounds.y - (h - bounds.h) / 2, w, h }
  return {
    id: newId('ep'),
    source: 'drawn',
    icon: null,
    d: roundPath(pathData(nodes, closed)),
    box,
    x: box.x + box.w / 2,
    y: box.y + box.h / 2,
    size: Math.max(box.w, box.h),
    rotation: 0,
    fill: closed ? 'tint' : null,
    stroke: closed ? null : 'tint',
    strokeWidth: closed ? 0 : 4,
  }
}

/** Fewer digits in unit-circle path data (1e-4 of the radius is far below a pixel). */
function roundPath(d: string): string {
  return d.replace(/-?\d*\.\d+(e-?\d+)?/g, (n) => String(Math.round(Number(n) * 1e4) / 1e4))
}

/** Icons used by an emblem, for the credits. */
export function iconsUsed(parts: readonly EmblemPart[]): string[] {
  return [...new Set(parts.flatMap((p) => (p.icon ? [p.icon] : [])))]
}

/** The topmost part whose (rotated) box contains `p`, so clicks in an icon's holes still grab it. */
export function partAt(parts: readonly EmblemPart[], p: { x: number; y: number }): EmblemPart | undefined {
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i]!
    const k = partScale(part)
    const a = (-part.rotation * Math.PI) / 180
    const dx = p.x - part.x
    const dy = p.y - part.y
    const lx = dx * Math.cos(a) - dy * Math.sin(a)
    const ly = dx * Math.sin(a) + dy * Math.cos(a)
    if (Math.abs(lx) <= (part.box.w * k) / 2 && Math.abs(ly) <= (part.box.h * k) / 2) return part
  }
  return undefined
}
