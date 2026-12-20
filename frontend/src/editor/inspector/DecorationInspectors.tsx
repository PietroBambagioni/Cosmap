import { useEffect, useRef } from 'react'
import { pointAt, segments } from '../../model/bezier'
import { convertMotif, followsArc, type Motif, type MotifType, type SunStyle } from '../../model/motifs'
import { EMPTY_TEXT_LOOK, resolveTextLook } from '../../model/styles'
import type { MapDoc, MapImage, Ornament, PathNode, Point, Region, TextLabel } from '../../model/types'
import { useDoc } from '../../store/document'
import { useEditor } from '../../store/editor'
import { Checkbox, NumberField, Section, Select, TextArea, TextField } from '../../ui/fields'
import { FillEditor, GlowEditor, StrokeEditor } from '../../ui/paintFields'
import { TextLookEditor } from '../LookEditors'
import { Details, editElement, styleMenu, type DraftOf } from './shared'

const DEFAULT_STROKE = { paint: { type: 'solid' as const, color: '#d9c48a' }, width: 2, dash: null, opacity: 1 }

export function RegionInspector({ region }: { region: Region }) {
  const edit = (fn: (r: DraftOf<'region'>) => void, gesture?: string) => editElement(region.id, 'region', fn, gesture)
  return (
    <>
      <Section title="Region">
        <label className="field">
          <span>Name</span>
          <TextField aria-label="Region name" value={region.name} allowBlank maxLength={200} onCommit={(name, g) => edit((r) => void (r.name = name), g)} />
        </label>
        <FillEditor label="Fill" value={region.fill} onCommit={(fill, g) => edit((r) => void (r.fill = fill), g)} />
        <Checkbox label="Outline" checked={region.stroke !== null} onChange={(on) => edit((r) => void (r.stroke = on ? DEFAULT_STROKE : null))} />
        {region.stroke && <StrokeEditor label="Outline" value={region.stroke} onCommit={(stroke, g) => edit((r) => void (r.stroke = stroke), g)} />}
        <p className="muted hint">Drag the squares to reshape, the dots between them to add a node. Double-click a node to make it smooth or sharp, Alt+click to remove it.</p>
      </Section>
      <Section title="Lore">
        <TextArea label="Markdown" value={region.lore} maxLength={200_000} onCommit={(v, g) => edit((r) => void (r.lore = v), g)} />
      </Section>
    </>
  )
}

export function ImageInspector({ image }: { image: MapImage }) {
  const edit = (fn: (i: DraftOf<'image'>) => void, gesture?: string) => editElement(image.id, 'image', fn, gesture)
  const aspect = image.width / image.height
  return (
    <Section title="Image">
      <div className="row">
        <NumberField label="X" value={image.center.x} onCommit={(v, g) => v !== null && edit((i) => void (i.center.x = v), g)} />
        <NumberField label="Y" value={image.center.y} onCommit={(v, g) => v !== null && edit((i) => void (i.center.y = v), g)} />
      </div>
      <div className="row">
        {/* the height follows, so the drawing keeps its shape */}
        <NumberField
          label="Width"
          value={image.width}
          min={0}
          exclusiveMin
          onCommit={(v, g) =>
            v !== null &&
            edit((i) => {
              i.width = v
              i.height = v / aspect
            }, g)
          }
        />
        <NumberField label="Rotation (°)" value={image.rotation} onCommit={(v, g) => v !== null && edit((i) => void (i.rotation = v), g)} />
        <NumberField label="Opacity" value={image.opacity} min={0} max={1} step={0.05} onCommit={(v, g) => v !== null && edit((i) => void (i.opacity = v), g)} />
      </div>
    </Section>
  )
}

const MOTIF_TYPES: readonly { value: MotifType; label: string }[] = [
  { value: 'ring', label: 'Ring' },
  { value: 'sun', label: 'Radiant sun' },
  { value: 'radiant', label: 'Radiant ring' },
  { value: 'star', label: 'Star' },
  { value: 'moon', label: 'Crescent moon' },
  { value: 'orbit', label: 'Beaded orbit' },
  { value: 'asteroids', label: 'Asteroid belt' },
]

const SUN_STYLES: readonly { value: SunStyle; label: string }[] = [
  { value: 'mixed', label: 'Straight and flame' },
  { value: 'straight', label: 'Straight, long and short' },
  { value: 'flame', label: 'Flame' },
]

export function OrnamentInspector({ ornament }: { ornament: Ornament }) {
  const edit = (fn: (o: DraftOf<'ornament'>) => void, gesture?: string) => editElement(ornament.id, 'ornament', fn, gesture)
  const { ticks, glow, motif } = ornament
  const arc = followsArc(motif)
  return (
    <Section title="Ornament">
      <div className="row">
        <NumberField label="X" value={ornament.center.x} onCommit={(v, g) => v !== null && edit((o) => void (o.center.x = v), g)} />
        <NumberField label="Y" value={ornament.center.y} onCommit={(v, g) => v !== null && edit((o) => void (o.center.y = v), g)} />
        <NumberField label="Radius" value={ornament.radius} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((o) => void (o.radius = v), g)} />
      </div>
      <Select
        label="Type"
        value={motif.type}
        options={MOTIF_TYPES}
        onChange={(type) => {
          const next = convertMotif(motif, type, ornament.radius)
          edit((o) => void (o.motif = next))
        }}
      />
      {/* keyed: a field left half typed must not carry over into another motif's field in its place */}
      <MotifFields key={motif.type} motif={motif} edit={edit} />
      {arc && (
        <div className="row">
          <NumberField
            label="From °"
            value={ornament.startAngle}
            min={ornament.endAngle - 360}
            max={ornament.endAngle - 0.1}
            onCommit={(v, g) => v !== null && edit((o) => void (o.startAngle = v), g)}
          />
          <NumberField
            label="To °"
            value={ornament.endAngle}
            min={ornament.startAngle + 0.1}
            max={ornament.startAngle + 360}
            onCommit={(v, g) => v !== null && edit((o) => void (o.endAngle = v), g)}
          />
          <button className="align-end" onClick={() => edit((o) => void (o.endAngle = o.startAngle + 360))}>
            Full ring
          </button>
        </div>
      )}
      <StrokeEditor label="Line" value={ornament.stroke} onCommit={(stroke, g) => edit((o) => void (o.stroke = stroke), g)} />
      {arc && (
        <NumberField label="Double line gap (0 = single)" value={ornament.doubleGap} min={0} onCommit={(v, g) => v !== null && edit((o) => void (o.doubleGap = v), g)} />
      )}
      <Checkbox
        label="Glow"
        checked={glow !== null}
        onChange={(on) => edit((o) => void (o.glow = on ? { color: '#f2c45a', radius: 6, opacity: 0.35 } : null))}
      />
      {glow && <GlowEditor value={glow} onCommit={(v, g) => edit((o) => void (o.glow = v), g)} />}
      {arc && (
        <Checkbox label="Ticks" checked={ticks !== null} onChange={(on) => edit((o) => void (o.ticks = on ? { count: 24, length: 10, width: 1.5 } : null))} />
      )}
      {arc && ticks && (
        <div className="row">
          <NumberField
            label="Count"
            value={ticks.count}
            min={1}
            max={720}
            step={1}
            onCommit={(v, g) => v !== null && Number.isInteger(v) && edit((o) => void (o.ticks && (o.ticks.count = v)), g)}
          />
          <NumberField label="Length" value={ticks.length} onCommit={(v, g) => v !== null && edit((o) => void (o.ticks && (o.ticks.length = v)), g)} />
          <NumberField label="Width" value={ticks.width} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((o) => void (o.ticks && (o.ticks.width = v)), g)} />
        </div>
      )}
      <NumberField
        label="Spin (°/s, < 0 = counter-clockwise)"
        value={ornament.spin}
        min={-360}
        max={360}
        step={1}
        onCommit={(v, g) => v !== null && edit((o) => void (o.spin = v), g)}
      />
    </Section>
  )
}

/** The fields of the ornament's own motif. */
function MotifFields({ motif, edit }: { motif: Motif; edit: (fn: (o: DraftOf<'ornament'>) => void, gesture?: string) => void }) {
  const whole = (v: number | null): v is number => v !== null && Number.isInteger(v)
  switch (motif.type) {
    case 'ring':
      return null
    case 'sun':
    case 'radiant':
      return (
        <>
          <div className="row">
            <NumberField label="Rays" value={motif.rays} min={3} max={96} step={1} onCommit={(v, g) => whole(v) && edit((o) => void ((o.motif.type === 'sun' || o.motif.type === 'radiant') && (o.motif.rays = v)), g)} />
            <NumberField label="Ray length" value={motif.length} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((o) => void ((o.motif.type === 'sun' || o.motif.type === 'radiant') && (o.motif.length = v)), g)} />
          </div>
          <Select label="Ray style" value={motif.style} options={SUN_STYLES} onChange={(style) => edit((o) => void ((o.motif.type === 'sun' || o.motif.type === 'radiant') && (o.motif.style = style)))} />
          <FillEditor label="Fill" value={motif.fill} onCommit={(fill, g) => edit((o) => void ((o.motif.type === 'sun' || o.motif.type === 'radiant') && (o.motif.fill = fill)), g)} />
        </>
      )
    case 'star':
      return (
        <>
          <div className="row">
            <NumberField label="Points" value={motif.points} min={3} max={32} step={1} onCommit={(v, g) => whole(v) && edit((o) => void (o.motif.type === 'star' && (o.motif.points = v)), g)} />
            <NumberField label="Inner radius" value={motif.inner} min={0} max={0.99} exclusiveMin step={0.05} onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'star' && (o.motif.inner = v)), g)} />
          </div>
          <div className="row">
            <NumberField label="Shade" value={motif.shade} min={0} max={1} step={0.05} onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'star' && (o.motif.shade = v)), g)} />
            <NumberField label="Turn °" value={motif.rotation} onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'star' && (o.motif.rotation = v)), g)} />
          </div>
          <FillEditor label="Fill" value={motif.fill} onCommit={(fill, g) => edit((o) => void (o.motif.type === 'star' && (o.motif.fill = fill)), g)} />
        </>
      )
    case 'moon':
      return (
        <>
          <div className="row">
            <NumberField label="Phase" value={motif.phase} min={0} max={1} exclusiveMin step={0.05} onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'moon' && (o.motif.phase = v)), g)} />
            <NumberField label="Turn °" value={motif.rotation} onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'moon' && (o.motif.rotation = v)), g)} />
          </div>
          <FillEditor label="Fill" value={motif.fill} onCommit={(fill, g) => edit((o) => void (o.motif.type === 'moon' && (o.motif.fill = fill)), g)} />
        </>
      )
    case 'orbit':
      return (
        <>
          <div className="row">
            <NumberField label="Beads" value={motif.beads} min={1} max={96} step={1} onCommit={(v, g) => whole(v) && edit((o) => void (o.motif.type === 'orbit' && (o.motif.beads = v)), g)} />
            <NumberField label="Bead size" value={motif.size} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'orbit' && (o.motif.size = v)), g)} />
          </div>
          {/* a bead is too small for a texture */}
          <FillEditor
            label="Fill"
            value={motif.fill}
            types={['solid', 'linear', 'radial']}
            onCommit={(fill, g) => edit((o) => void (o.motif.type === 'orbit' && (o.motif.fill = fill)), g)}
          />
        </>
      )
    case 'asteroids':
      return (
        <>
          <div className="row">
            <NumberField label="Rocks" value={motif.rocks} min={1} max={400} step={1} onCommit={(v, g) => whole(v) && edit((o) => void (o.motif.type === 'asteroids' && (o.motif.rocks = v)), g)} />
            <NumberField label="Rock size" value={motif.size} min={0} exclusiveMin onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'asteroids' && (o.motif.size = v)), g)} />
            <NumberField label="Spread" value={motif.spread} min={0} onCommit={(v, g) => v !== null && edit((o) => void (o.motif.type === 'asteroids' && (o.motif.spread = v)), g)} />
          </div>
          <div className="row">
            <NumberField label="Seed" value={motif.seed} min={0} max={1_000_000} step={1} onCommit={(v, g) => whole(v) && edit((o) => void (o.motif.type === 'asteroids' && (o.motif.seed = v)), g)} />
            <button className="align-end" onClick={() => edit((o) => void (o.motif.type === 'asteroids' && (o.motif.seed = Math.floor(Math.random() * 1_000_001))))}>
              Shuffle
            </button>
          </div>
          {/* a rock is too small for a texture */}
          <FillEditor
            label="Fill"
            value={motif.fill}
            types={['solid', 'linear', 'radial']}
            onCommit={(fill, g) => edit((o) => void (o.motif.type === 'asteroids' && (o.motif.fill = fill)), g)}
          />
        </>
      )
  }
}

type Placement = TextLabel['placement']

/** A gentle arc centred on `p`, the starting shape of text on its own path. */
function arcAround(p: Point): PathNode[] {
  return [
    { x: p.x - 120, y: p.y, handleIn: null, handleOut: { x: 70, y: -45 } },
    { x: p.x + 120, y: p.y, handleIn: { x: -70, y: -45 }, handleOut: null },
  ]
}

/** Where a placement sits, to convert it to another kind. */
function anchorOf(placement: Placement, map: MapDoc): Point {
  if (placement.type === 'point') return placement
  if (placement.type === 'path') {
    // the middle of the path: halfway along the middle segment, or the middle node
    const segs = segments(placement.nodes)
    const middle = segs[Math.floor(segs.length / 2)]
    return middle ? pointAt(middle, segs.length % 2 === 1 ? 0.5 : 0) : placement.nodes[0]!
  }
  const link = map.elements.find((e) => e.id === placement.linkId)
  const world = (id: string) => map.elements.find((e) => e.id === id && e.kind === 'world') as { center: Point } | undefined
  if (link?.kind !== 'link') return { x: 0, y: 0 }
  const a = world(link.source.worldId)?.center ?? { x: 0, y: 0 }
  const b = world(link.target.worldId)?.center ?? a
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function convertPlacement(placement: Placement, type: Placement['type'], map: MapDoc): Placement {
  if (type === placement.type) return placement
  const at = anchorOf(placement, map)
  switch (type) {
    case 'point':
      return { type, x: at.x, y: at.y, rotation: 0 }
    case 'path':
      return { type, nodes: arcAround(at), offset: 0.5, dy: 0 }
    case 'link': {
      const link = map.elements.find((e) => e.kind === 'link')
      return link ? { type, linkId: link.id, offset: 0.5, dy: -8 } : placement
    }
  }
}

/** Point, own path or link placement, shared by texts and group labels. */
export function PlacementFields({ placement, map, onChange }: { placement: Placement; map: MapDoc; onChange: (p: Placement, gesture?: string) => void }) {
  const links = map.elements.filter((e) => e.kind === 'link')
  const linkName = (id: string) => {
    const link = links.find((l) => l.id === id)
    return link?.name || `Link ${links.indexOf(link!) + 1}`
  }
  return (
    <>
      <Select
        label="Placement"
        value={placement.type}
        options={[
          { value: 'point', label: 'At a point' },
          { value: 'path', label: 'Along its own path' },
          ...(links.length > 0 || placement.type === 'link' ? [{ value: 'link' as const, label: 'Along a link' }] : []),
        ]}
        onChange={(type) => onChange(convertPlacement(placement, type, map))}
      />
      {placement.type === 'point' && (
        <div className="row">
          <NumberField label="X" value={placement.x} onCommit={(v, g) => v !== null && onChange({ ...placement, x: v }, g)} />
          <NumberField label="Y" value={placement.y} onCommit={(v, g) => v !== null && onChange({ ...placement, y: v }, g)} />
          <NumberField label="Rotation" value={placement.rotation} onCommit={(v, g) => v !== null && onChange({ ...placement, rotation: v }, g)} />
        </div>
      )}
      {placement.type === 'link' && (
        <Select
          label="Link"
          value={placement.linkId}
          options={links.map((l) => ({ value: l.id, label: linkName(l.id) }))}
          onChange={(linkId) => onChange({ ...placement, linkId })}
        />
      )}
      {placement.type !== 'point' && (
        <div className="row">
          <NumberField
            label="Position (0–1)"
            value={placement.offset}
            min={0}
            max={1}
            step={0.05}
            onCommit={(v, g) => v !== null && onChange({ ...placement, offset: v }, g)}
          />
          <NumberField label="Lift" value={placement.dy} step={1} onCommit={(v, g) => v !== null && onChange({ ...placement, dy: v }, g)} />
        </div>
      )}
    </>
  )
}

export function TextInspector({ text, map }: { text: TextLabel; map: MapDoc }) {
  const doc = useDoc()
  const textStyles = styleMenu(doc, 'text')
  const focus = useEditor((s) => s.focusRequest === text.id)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!focus) return
    // after the click that placed the text has finished moving focus to the canvas
    const timer = setTimeout(() => {
      field.current?.focus()
      field.current?.select()
      useEditor.getState().requestFocus(null)
    })
    return () => clearTimeout(timer)
  }, [focus])
  const edit = (fn: (t: DraftOf<'text'>) => void, gesture?: string) => editElement(text.id, 'text', fn, gesture)
  return (
    <>
      <Section title="Text">
        <TextField
          aria-label="Text"
          value={text.text}
          maxLength={2000}
          ref={field}
          onCommit={(v, g) => edit((t) => void (t.text = v), g)}
        />
        <PlacementFields placement={text.placement} map={map} onChange={(placement, g) => edit((t) => void (t.placement = placement), g)} />
      </Section>
      <Section title="Style">
        <Select
          label="Text style"
          value={textStyles.shown(text.styleId)}
          options={textStyles.options}
          onChange={(v) => edit((t) => void (t.styleId = v || null))}
        />
        <Details title="Overrides">
          <TextLookEditor
            look={text.overrides}
            inherited={resolveTextLook(doc, text.styleId, EMPTY_TEXT_LOOK)}
            nullable
            onChange={(patch, g) => edit((t) => void Object.assign(t.overrides, patch), g)}
          />
        </Details>
      </Section>
    </>
  )
}
