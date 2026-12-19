import { useId, useRef, useState, type ReactNode } from 'react'
import { newId } from '../model/ids'
import type { Fill, GradientStop, Glow, Outline, Stroke } from '../model/types'
import { NumberField, Select } from './fields'

type Commit<T> = (value: T, gesture: string) => void

const HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/

/** A color picker plus a hex field (the hex field also accepts #rrggbbaa). */
export function ColorField({ label, value, onCommit }: { label: string; value: string; onCommit: Commit<string> }) {
  const gesture = useRef(newId('edit'))
  const [draft, setDraft] = useState<string | null>(null)
  const id = useId()
  const renew = () => (gesture.current = newId('edit'))
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <span className="row color-field">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value.slice(0, 7)}
          onFocus={renew}
          onChange={(e) => onCommit(e.target.value + value.slice(7), gesture.current)}
        />
        <input
          id={id}
          value={draft ?? value}
          aria-invalid={draft !== null && !HEX.test(draft)}
          onFocus={renew}
          onChange={(e) => {
            setDraft(e.target.value)
            if (HEX.test(e.target.value)) onCommit(e.target.value.toLowerCase(), gesture.current)
          }}
          onBlur={() => setDraft(null)}
        />
      </span>
    </label>
  )
}

const FILL_TYPES = [
  { value: 'solid', label: 'Solid' },
  { value: 'linear', label: 'Linear gradient' },
  { value: 'radial', label: 'Radial gradient' },
  { value: 'texture', label: 'Texture' },
] as const

function firstColor(fill: Fill): string {
  switch (fill.type) {
    case 'solid':
      return fill.color
    case 'texture':
      return fill.base
    default:
      return fill.stops[0]?.color ?? '#808080'
  }
}

/** `hex` a third of the way to white, or to black if it is light (alpha kept): a second color that stands apart. */
function shade(hex: string): string {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const [r, g, b] = channels as [number, number, number]
  const target = r * 0.299 + g * 0.587 + b * 0.114 > 140 ? 0 : 255
  return `#${channels.map((c) => Math.round(c + (target - c) / 3).toString(16).padStart(2, '0')).join('')}${hex.slice(7)}`
}

function lastColor(fill: Fill): string {
  switch (fill.type) {
    case 'solid':
      // a gradient or texture of one color would look just like the solid fill it came from
      return shade(fill.color)
    case 'texture':
      return fill.ink
    default:
      return fill.stops.at(-1)?.color ?? '#202020'
  }
}

/** Convert a fill to another type, keeping its colors. */
export function convertFill(fill: Fill, type: Fill['type']): Fill {
  const stops: GradientStop[] = [
    { offset: 0, color: firstColor(fill) },
    { offset: 1, color: lastColor(fill) },
  ]
  switch (type) {
    case 'solid':
      return { type, color: firstColor(fill) }
    case 'linear':
      return { type, angle: 90, stops: fill.type === 'radial' ? fill.stops : stops }
    case 'radial':
      return { type, cx: 0.35, cy: 0.3, stops: fill.type === 'linear' ? fill.stops : stops }
    case 'texture':
      return { type, preset: 'noise', base: firstColor(fill), ink: lastColor(fill), scale: 1, seed: 1, opacity: 0.6 }
  }
}

export function FillEditor<F extends Fill>({
  label,
  value,
  onCommit,
  types = ['solid', 'linear', 'radial', 'texture'],
}: {
  label: string
  value: F
  onCommit: Commit<F>
  /** The fill types allowed; the commit only ever produces these. */
  types?: readonly F['type'][]
}) {
  const options = FILL_TYPES.filter((t) => (types as readonly string[]).includes(t.value))
  const commit = onCommit as Commit<Fill>
  return (
    <fieldset className="paint">
      <legend>{label}</legend>
      {options.length > 1 && (
        <Select label="Type" value={value.type} options={options} onChange={(t) => commit(convertFill(value, t), newId('edit'))} />
      )}
      <FillFields value={value as Fill} onCommit={commit} />
    </fieldset>
  )
}

function FillFields({ value, onCommit }: { value: Fill; onCommit: Commit<Fill> }) {
  switch (value.type) {
    case 'solid':
      return <ColorField label="Color" value={value.color} onCommit={(color, g) => onCommit({ ...value, color }, g)} />
    case 'linear':
      return (
        <>
          <NumberField label="Angle (°)" value={value.angle} onCommit={(angle, g) => angle !== null && onCommit({ ...value, angle }, g)} />
          <StopsEditor stops={value.stops} onCommit={(stops, g) => onCommit({ ...value, stops }, g)} />
        </>
      )
    case 'radial':
      return (
        <>
          <div className="row">
            <NumberField label="Light X" value={value.cx} min={0} max={1} step={0.05} onCommit={(cx, g) => cx !== null && onCommit({ ...value, cx }, g)} />
            <NumberField label="Light Y" value={value.cy} min={0} max={1} step={0.05} onCommit={(cy, g) => cy !== null && onCommit({ ...value, cy }, g)} />
          </div>
          <StopsEditor stops={value.stops} onCommit={(stops, g) => onCommit({ ...value, stops }, g)} />
        </>
      )
    case 'texture':
      return <TextureFields value={value} onCommit={onCommit} />
  }
}

const TEXTURE_PRESETS = [
  { value: 'noise', label: 'Noise' },
  { value: 'fingerprint', label: 'Fingerprint lines' },
  { value: 'stars', label: 'Star field' },
  { value: 'parchment', label: 'Parchment' },
  { value: 'sea', label: 'Astral sea' },
  { value: 'waves', label: 'Wave scales' },
  { value: 'hatch', label: 'Engraved hatching' },
  { value: 'stipple', label: 'Stipple' },
] as const

function TextureFields({ value, onCommit }: { value: Extract<Fill, { type: 'texture' }>; onCommit: Commit<Fill> }) {
  return (
    <>
      <Select label="Pattern" value={value.preset} options={TEXTURE_PRESETS} onChange={(preset) => onCommit({ ...value, preset }, newId('edit'))} />
      <div className="row">
        <ColorField label="Base" value={value.base} onCommit={(base, g) => onCommit({ ...value, base }, g)} />
        <ColorField label="Ink" value={value.ink} onCommit={(ink, g) => onCommit({ ...value, ink }, g)} />
      </div>
      <div className="row">
        <NumberField label="Scale" value={value.scale} min={0} exclusiveMin max={100} step={0.1} onCommit={(scale, g) => scale !== null && onCommit({ ...value, scale }, g)} />
        <NumberField label="Seed" value={value.seed} min={0} max={1_000_000} step={1} onCommit={(seed, g) => seed !== null && Number.isInteger(seed) && onCommit({ ...value, seed }, g)} />
        <NumberField label="Opacity" value={value.opacity} min={0} max={1} step={0.05} onCommit={(opacity, g) => opacity !== null && onCommit({ ...value, opacity }, g)} />
      </div>
    </>
  )
}

/** Mix two #rrggbb or #rrggbbaa colors channel by channel; the result has an alpha if either has one. */
function mix(a: string, b: string, t: number): string {
  const channels = (hex: string) => [1, 3, 5, 7].map((i) => parseInt(hex.slice(i, i + 2) || 'ff', 16))
  const [from, to] = [channels(a), channels(b)]
  const out = from.map((c, i) => Math.round(c + (to[i]! - c) * t).toString(16).padStart(2, '0'))
  return `#${out.slice(0, 3).join('')}${a.length > 7 || b.length > 7 ? out[3] : ''}`
}

/**
 * Add a stop halfway across the widest gap between two stops, in the color the gradient has there:
 * the look is unchanged until the new stop is edited, and from then on the edit shows.
 * The stops come back in offset order.
 */
export function addStop(stops: readonly GradientStop[]): GradientStop[] {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset)
  const gap = (i: number) => sorted[i + 1]!.offset - sorted[i]!.offset
  let at = 0
  for (let i = 1; i < sorted.length - 1; i++) if (gap(i) > gap(at)) at = i
  const [left, right] = [sorted[at]!, sorted[at + 1]!]
  const stop = { offset: (left.offset + right.offset) / 2, color: mix(left.color, right.color, 0.5) }
  return [...sorted.slice(0, at + 1), stop, ...sorted.slice(at + 1)]
}

function StopsEditor({ stops, onCommit }: { stops: GradientStop[]; onCommit: Commit<GradientStop[]> }) {
  const set = (i: number, stop: GradientStop, g: string) => onCommit(stops.map((s, j) => (j === i ? stop : s)), g)
  return (
    <div className="stops">
      {stops.map((stop, i) => (
        <div className="row" key={i}>
          <ColorField label={`Stop ${i + 1}`} value={stop.color} onCommit={(color, g) => set(i, { ...stop, color }, g)} />
          <NumberField label="At" value={stop.offset} min={0} max={1} step={0.05} onCommit={(offset, g) => offset !== null && set(i, { ...stop, offset }, g)} />
          {stops.length > 2 && (
            <button className="icon align-end" aria-label={`Remove stop ${i + 1}`} onClick={() => onCommit(stops.filter((_, j) => j !== i), newId('edit'))}>
              ×
            </button>
          )}
        </div>
      ))}
      {stops.length < 16 && (
        <button onClick={() => onCommit(addStop(stops), newId('edit'))}>Add stop</button>
      )}
    </div>
  )
}

export function StrokeEditor({ label, value, onCommit }: { label: string; value: Stroke; onCommit: Commit<Stroke> }) {
  return (
    <fieldset className="paint">
      <legend>{label}</legend>
      <FillEditor label="Paint" value={value.paint} types={['solid', 'linear']} onCommit={(paint, g) => onCommit({ ...value, paint }, g)} />
      <div className="row">
        <NumberField label="Width" value={value.width} min={0} step={0.5} onCommit={(width, g) => width !== null && onCommit({ ...value, width }, g)} />
        <NumberField label="Opacity" value={value.opacity} min={0} max={1} step={0.05} onCommit={(opacity, g) => opacity !== null && onCommit({ ...value, opacity }, g)} />
      </div>
      <DashField value={value.dash} onCommit={(dash, g) => onCommit({ ...value, dash: dash.length ? dash : null }, g)} />
    </fieldset>
  )
}

/** Dash pattern as space-separated positive numbers; empty = solid. With `dots` (round-capped lines), 0 draws a dot. */
export function DashField({ value, onCommit, dots = false }: { value: number[] | null; onCommit: Commit<number[]>; dots?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const gesture = useRef(newId('edit'))
  const parse = (text: string): number[] | null => {
    const parts = text.trim() === '' ? [] : text.trim().split(/[\s,]+/).map(Number)
    const lengthsOk = parts.every((n) => Number.isFinite(n) && (dots ? n >= 0 : n > 0))
    const visible = parts.length === 0 || parts.some((n) => n > 0)
    return parts.length <= 8 && lengthsOk && visible ? parts : null
  }
  const id = useId()
  return (
    <label className="field" htmlFor={id}>
      <span>{dots ? 'Dashes (empty = solid, 0 = dot)' : 'Dashes (empty = solid)'}</span>
      <input
        id={id}
        value={draft ?? (value ?? []).join(' ')}
        placeholder={dots ? 'e.g. 2 5, or 0 6 for dots' : 'e.g. 2 5'}
        aria-invalid={draft !== null && parse(draft) === null}
        onFocus={() => (gesture.current = newId('edit'))}
        onChange={(e) => {
          setDraft(e.target.value)
          const parsed = parse(e.target.value)
          if (parsed) onCommit(parsed, gesture.current)
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  )
}

export function GlowEditor({ value, onCommit }: { value: Glow; onCommit: Commit<Glow> }) {
  return (
    <fieldset className="paint">
      <legend>Glow</legend>
      <ColorField label="Color" value={value.color} onCommit={(color, g) => onCommit({ ...value, color }, g)} />
      <div className="row">
        <NumberField label="Radius" value={value.radius} min={0} step={0.5} onCommit={(radius, g) => radius !== null && onCommit({ ...value, radius }, g)} />
        <NumberField label="Opacity" value={value.opacity} min={0} max={1} step={0.05} onCommit={(opacity, g) => opacity !== null && onCommit({ ...value, opacity }, g)} />
      </div>
    </fieldset>
  )
}

export function OutlineEditor({ value, onCommit }: { value: Outline; onCommit: Commit<Outline> }) {
  return (
    <div className="row">
      <ColorField label="Outline" value={value.color} onCommit={(color, g) => onCommit({ ...value, color }, g)} />
      <NumberField label="Width" value={value.width} min={0} step={0.5} onCommit={(width, g) => width !== null && onCommit({ ...value, width }, g)} />
    </div>
  )
}

/**
 * A look field that may inherit (null). Inheriting shows a button that starts
 * an override from the inherited value.
 */
export function Inheritable<T>({
  label,
  value,
  inherited,
  nullable,
  onCommit,
  children,
}: {
  label: string
  value: T | null
  inherited: T
  nullable: boolean
  onCommit: (value: T | null, gesture: string) => void
  children: (value: T) => ReactNode
}) {
  if (!nullable) return <>{children(value ?? inherited)}</>
  if (value === null) {
    return (
      <div className="inherit row">
        <span className="spacer">{label}</span>
        <span className="muted">inherited</span>
        <button onClick={() => onCommit(inherited, newId('edit'))} aria-label={`Override ${label}`}>
          Override
        </button>
      </div>
    )
  }
  return (
    <div className="overridden">
      {children(value)}
      <button className="link" onClick={() => onCommit(null, newId('edit'))} aria-label={`Inherit ${label}`}>
        inherit {label.toLowerCase()}
      </button>
    </div>
  )
}
