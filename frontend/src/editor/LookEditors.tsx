/**
 * Editors for world, link and text looks. With `nullable`, every field can
 * inherit (null) and `inherited` supplies the value an override starts from;
 * without it (project defaults) every field is set.
 */
import type { ResolvedLinkLook, ResolvedTextLook, ResolvedWorldLook } from '../model/styles'
import type { LinkLook, TextLook, WorldLook } from '../model/types'
import { Checkbox, NumberField, Select } from '../ui/fields'
import { ColorField, DashField, FillEditor, GlowEditor, Inheritable, OutlineEditor, StrokeEditor } from '../ui/paintFields'
import { newId } from '../model/ids'

type Change<L> = (patch: Partial<L>, gesture: string) => void

interface Props<L, R> {
  look: L
  inherited: R
  nullable: boolean
  onChange: Change<L>
}

export function WorldLookEditor({ look, inherited, nullable, onChange }: Props<WorldLook, ResolvedWorldLook>) {
  return (
    <div className="look-editor">
      <Inheritable label="Fill" value={look.fill} inherited={inherited.fill} nullable={nullable} onCommit={(fill, g) => onChange({ fill }, g)}>
        {(fill) => <FillEditor label="Fill" value={fill} onCommit={(v, g) => onChange({ fill: v }, g)} />}
      </Inheritable>
      <Inheritable label="Border" value={look.border} inherited={inherited.border} nullable={nullable} onCommit={(border, g) => onChange({ border }, g)}>
        {(border) => <StrokeEditor label="Border" value={border} onCommit={(v, g) => onChange({ border: v }, g)} />}
      </Inheritable>
      <Inheritable label="Glow" value={look.glow} inherited={inherited.glow} nullable={nullable} onCommit={(glow, g) => onChange({ glow }, g)}>
        {(glow) => <GlowEditor value={glow} onCommit={(v, g) => onChange({ glow: v }, g)} />}
      </Inheritable>
      <Inheritable label="Accent" value={look.accent} inherited={inherited.accent} nullable={nullable} onCommit={(accent, g) => onChange({ accent }, g)}>
        {(accent) => <ColorField label="Accent (emblem tint)" value={accent} onCommit={(v, g) => onChange({ accent: v }, g)} />}
      </Inheritable>
      <Inheritable label="Pulse" value={look.pulse} inherited={inherited.pulse} nullable={nullable} onCommit={(pulse, g) => onChange({ pulse }, g)}>
        {(pulse) => (
          <NumberField
            label="Pulse (s a breath of the glow, 0 = still)"
            value={pulse}
            min={0}
            max={60}
            step={0.5}
            onCommit={(n, g) => n !== null && onChange({ pulse: n }, g)}
          />
        )}
      </Inheritable>
    </div>
  )
}

const MARKERS = [
  { value: 'none', label: 'None' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'dot', label: 'Dot' },
  { value: 'star', label: 'Star' },
] as const

type MarkerColor = NonNullable<LinkLook['markerColor']>

/** The markers' color: the line's own color at each end, or a fixed one. */
function MarkerColorField({ value, onCommit }: { value: MarkerColor; onCommit: (color: MarkerColor, gesture: string) => void }) {
  return (
    <div className="color-ref">
      <Select
        label="Marker color"
        value={value === 'line' ? 'line' : 'color'}
        options={[
          { value: 'line', label: 'Same as line' },
          { value: 'color', label: 'Color' },
        ]}
        onChange={(kind) => onCommit(kind === 'line' ? 'line' : '#eef1ea', newId('edit'))}
      />
      {value !== 'line' && <ColorField label="Custom marker color" value={value} onCommit={onCommit} />}
    </div>
  )
}

export function LinkLookEditor({ look, inherited, nullable, onChange }: Props<LinkLook, ResolvedLinkLook>) {
  const field = <K extends keyof LinkLook>(key: K, label: string, render: (v: NonNullable<LinkLook[K]>) => React.ReactNode) => (
    <Inheritable
      label={label}
      value={look[key] as NonNullable<LinkLook[K]> | null}
      inherited={inherited[key] as NonNullable<LinkLook[K]>}
      nullable={nullable}
      onCommit={(v, g) => onChange({ [key]: v } as Partial<LinkLook>, g)}
    >
      {render}
    </Inheritable>
  )
  const num = (key: 'width' | 'endWidth' | 'wobble' | 'meander' | 'opacity' | 'flow', label: string, opts: { min: number; max?: number; exclusiveMin?: boolean; step: number }) =>
    field(key, label, (v) => (
      <NumberField label={label} value={v} {...opts} onCommit={(n, g) => n !== null && onChange({ [key]: n }, g)} />
    ))
  return (
    <div className="look-editor">
      {field('color', 'Start color', (v) => <ColorField label="Start color" value={v} onCommit={(c, g) => onChange({ color: c }, g)} />)}
      {field('endColor', 'End color', (v) => <ColorField label="End color" value={v} onCommit={(c, g) => onChange({ endColor: c }, g)} />)}
      {num('width', 'Start width', { min: 0, exclusiveMin: true, step: 0.5 })}
      {num('endWidth', 'End width', { min: 0, exclusiveMin: true, step: 0.5 })}
      {field('dash', 'Dashes', (v) => <DashField dots value={v} onCommit={(d, g) => onChange({ dash: d }, g)} />)}
      {field('startMarker', 'Start marker', (v) => (
        <Select label="Start marker" value={v} options={MARKERS} onChange={(m) => onChange({ startMarker: m }, newId('edit'))} />
      ))}
      {field('endMarker', 'End marker', (v) => (
        <Select label="End marker" value={v} options={MARKERS} onChange={(m) => onChange({ endMarker: m }, newId('edit'))} />
      ))}
      {field('markerColor', 'Marker color', (v) => <MarkerColorField value={v} onCommit={(c, g) => onChange({ markerColor: c }, g)} />)}
      {field('outline', 'Outline', (v) => <OutlineEditor value={v} onCommit={(o, g) => onChange({ outline: o }, g)} />)}
      {field('glow', 'Glow', (v) => <GlowEditor value={v} onCommit={(gl, g) => onChange({ glow: gl }, g)} />)}
      {num('wobble', 'Wobble', { min: 0, max: 1, step: 0.05 })}
      {num('meander', 'Meander', { min: 0, max: 1, step: 0.05 })}
      {num('opacity', 'Opacity', { min: 0, max: 1, step: 0.05 })}
      {num('flow', 'Flow (units/s, 0 = still)', { min: 0, max: 1000, step: 5 })}
    </div>
  )
}

const FONTS = [
  { value: 'Cinzel', label: 'Cinzel' },
  { value: 'Cormorant Garamond', label: 'Cormorant Garamond' },
  { value: 'IM Fell English', label: 'IM Fell English' },
] as const

const WEIGHTS = [
  { value: '400', label: 'Regular' },
  { value: '500', label: 'Medium' },
  { value: '600', label: 'Semibold' },
  { value: '700', label: 'Bold' },
] as const

export function TextLookEditor({ look, inherited, nullable, onChange }: Props<TextLook, ResolvedTextLook>) {
  const field = <K extends keyof TextLook>(key: K, label: string, render: (v: NonNullable<TextLook[K]>) => React.ReactNode) => (
    <Inheritable
      label={label}
      value={look[key] as NonNullable<TextLook[K]> | null}
      inherited={inherited[key] as NonNullable<TextLook[K]>}
      nullable={nullable}
      onCommit={(v, g) => onChange({ [key]: v } as Partial<TextLook>, g)}
    >
      {render}
    </Inheritable>
  )
  return (
    <div className="look-editor">
      {field('fontFamily', 'Font', (v) => (
        <Select label="Font" value={v} options={FONTS} onChange={(f) => onChange({ fontFamily: f }, newId('edit'))} />
      ))}
      {field('fontSize', 'Size', (v) => (
        <NumberField label="Size" value={v} min={0} exclusiveMin step={1} onCommit={(n, g) => n !== null && onChange({ fontSize: n }, g)} />
      ))}
      {field('fontWeight', 'Weight', (v) => (
        <Select
          label="Weight"
          value={String(v) as (typeof WEIGHTS)[number]['value']}
          options={WEIGHTS}
          onChange={(w) => onChange({ fontWeight: Number(w) as 400 | 500 | 600 | 700 }, newId('edit'))}
        />
      ))}
      {field('italic', 'Italic', (v) => <Checkbox label="Italic" checked={v} onChange={(i) => onChange({ italic: i }, newId('edit'))} />)}
      {field('uppercase', 'Uppercase', (v) => (
        <Checkbox label="Uppercase" checked={v} onChange={(u) => onChange({ uppercase: u }, newId('edit'))} />
      ))}
      {field('letterSpacing', 'Letter spacing', (v) => (
        <NumberField label="Letter spacing (em)" value={v} step={0.01} onCommit={(n, g) => n !== null && onChange({ letterSpacing: n }, g)} />
      ))}
      {field('color', 'Color', (v) => <ColorField label="Color" value={v} onCommit={(c, g) => onChange({ color: c }, g)} />)}
      {field('outline', 'Outline', (v) => <OutlineEditor value={v} onCommit={(o, g) => onChange({ outline: o }, g)} />)}
    </div>
  )
}
