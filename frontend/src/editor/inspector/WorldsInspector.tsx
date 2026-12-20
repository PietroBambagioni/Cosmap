import { EMPTY_WORLD_LOOK, resolveWorldLook } from '../../model/styles'
import type { Group, MapDoc, World, WorldLook } from '../../model/types'
import { useDoc, useDocument } from '../../store/document'
import { Checkbox, NumberField, Section, Select } from '../../ui/fields'
import { deleteSelection, groupSelection } from '../actions'
import { WorldLookEditor } from '../LookEditors'
import { ArrangeFields } from './ArrangeFields'
import { MoveToSubmap } from './MapLinksFields'
import { Details, styleMenu, type DraftOf } from './shared'

/** The value a select shows where the worlds differ; never a real id. */
const MIXED = '\u0000mixed'

/** Whether two values from the document are the same, whatever the order of their keys. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** The first world's value, and whether any of the others has another. */
function common<T>(values: readonly T[]): { value: T; mixed: boolean } {
  const value = values[0]!
  return { value, mixed: values.some((v) => !same(v, value)) }
}

/** A select that shows "Mixed" where the worlds differ, and sets every world to what is picked. */
function MixedSelect({ label, values, options, onChange }: { label: string; values: string[]; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const { value, mixed } = common(values)
  return (
    <Select
      label={label}
      value={mixed ? MIXED : value}
      options={mixed ? [{ value: MIXED, label: 'Mixed' }, ...options] : options}
      onChange={(v) => v !== MIXED && onChange(v)}
    />
  )
}

/** A number field that is blank, saying "Mixed", where the worlds differ. */
function MixedNumber({ label, values, onCommit, ...limits }: { label: string; values: number[]; onCommit: (value: number, gesture: string) => void; min?: number; exclusiveMin?: boolean }) {
  const { value, mixed } = common(values)
  return <NumberField label={label} value={mixed ? null : value} placeholder={mixed ? 'Mixed' : undefined} onCommit={(v, g) => v !== null && onCommit(v, g)} {...limits} />
}

/**
 * Several worlds edited at once: what they look like and where they are shown. A field shows the value they share, or
 * "Mixed"; a change sets it on all of them. Names, lore, emblems, submaps and ways out stay one world's own.
 */
export function WorldsInspector({ map, worlds }: { map: MapDoc; worlds: World[] }) {
  const doc = useDoc()
  const ids = new Set(worlds.map((w) => w.id))
  const edit = (fn: (w: DraftOf<'world'>) => void, gesture?: string) =>
    useDocument.getState().apply((d) => {
      for (const e of d.maps.find((m) => m.id === map.id)?.elements ?? []) if (e.kind === 'world' && ids.has(e.id)) fn(e)
    }, gesture)
  const first = worlds[0]!
  const group = map.elements.find((e): e is Group => e.kind === 'group' && e.id === first.groupId)
  // a world in a group with no style of its own takes its group's; one outside a group, the first style
  const grouped = worlds.filter((w) => w.groupId !== null).length
  const worldStyles = styleMenu(
    doc,
    'world',
    grouped === 0 ? undefined : grouped === worlds.length ? 'From group' : `From group, or ${doc.styles.world[0]?.name ?? 'none'}`,
  )
  const textStyles = styleMenu(doc, 'text')
  const inherited = resolveWorldLook(doc, { ...first, overrides: EMPTY_WORLD_LOOK }, group)
  const looks = Object.keys(EMPTY_WORLD_LOOK) as (keyof WorldLook)[]
  const differing = looks.filter((key) => common(worlds.map((w) => w.overrides[key])).mixed)
  const visible = common(worlds.map((w) => w.label.visible))
  // a zoom bound is set on every world, so it must suit each one's other bound
  const lowestMax = Math.min(...worlds.map((w) => w.maxZoom ?? Infinity))
  const highestMin = Math.max(...worlds.map((w) => w.minZoom ?? 0))
  const minZoom = common(worlds.map((w) => w.minZoom))
  const maxZoom = common(worlds.map((w) => w.maxZoom))

  return (
    <div className="inspector">
      <Section title={`${worlds.length} worlds`}>
        <MixedNumber label="Radius" values={worlds.map((w) => w.radius)} min={0} exclusiveMin onCommit={(v, g) => edit((w) => void (w.radius = v), g)} />
      </Section>
      <ArrangeFields map={map} elements={worlds} />
      <Section title="Style">
        <MixedSelect
          label="World style"
          values={worlds.map((w) => worldStyles.shown(w.styleId))}
          options={worldStyles.options}
          onChange={(v) => edit((w) => void (w.styleId = v || null))}
        />
        <Details title="Overrides">
          {differing.length > 0 && (
            <p className="muted">
              {differing.join(', ')}: these worlds differ, shown here as on the first. A change sets it on all of them.
            </p>
          )}
          <WorldLookEditor look={first.overrides} inherited={inherited} nullable onChange={(patch, g) => edit((w) => void Object.assign(w.overrides, patch), g)} />
        </Details>
      </Section>
      <Section title="Label">
        <Checkbox label="Show label" checked={visible.value} mixed={visible.mixed} onChange={(v) => edit((w) => void (w.label.visible = v))} />
        <div className="row">
          <MixedSelect
            label="Shape"
            values={worlds.map((w) => w.label.variant)}
            options={[
              { value: 'plain', label: 'Plain' },
              { value: 'banner', label: 'Banner' },
            ]}
            onChange={(v) => edit((w) => void (w.label.variant = v as World['label']['variant']))}
          />
          <MixedSelect
            label="Text style"
            values={worlds.map((w) => textStyles.shown(w.label.textStyleId))}
            options={textStyles.options}
            onChange={(v) => edit((w) => void (w.label.textStyleId = v || null))}
          />
        </div>
        <div className="row">
          <MixedNumber label="Offset X" values={worlds.map((w) => w.label.dx)} onCommit={(v, g) => edit((w) => void (w.label.dx = v), g)} />
          <MixedNumber label="Offset Y" values={worlds.map((w) => w.label.dy)} onCommit={(v, g) => edit((w) => void (w.label.dy = v), g)} />
        </div>
      </Section>
      <Section title="Placement">
        <MixedSelect label="Layer" values={worlds.map((w) => w.layerId)} options={map.layers.map((l) => ({ value: l.id, label: l.name }))} onChange={(v) => edit((w) => void (w.layerId = v))} />
        <div className="row">
          <NumberField
            label="Min zoom"
            value={minZoom.mixed ? null : minZoom.value}
            nullable
            min={0}
            exclusiveMin
            max={Number.isFinite(lowestMax) ? lowestMax : undefined}
            placeholder={minZoom.mixed ? 'Mixed' : 'any'}
            onCommit={(v, g) => edit((w) => void (w.minZoom = v), g)}
          />
          <NumberField
            label="Max zoom"
            value={maxZoom.mixed ? null : maxZoom.value}
            nullable
            min={highestMin}
            exclusiveMin={highestMin === 0}
            placeholder={maxZoom.mixed ? 'Mixed' : 'any'}
            onCommit={(v, g) => edit((w) => void (w.maxZoom = v), g)}
          />
        </div>
        <MoveToSubmap map={map} ids={worlds.map((w) => w.id)} />
      </Section>
      <button onClick={groupSelection}>Group {worlds.length} worlds (⌘G)</button>
      <button className="danger" onClick={deleteSelection}>
        Delete
      </button>
    </div>
  )
}
