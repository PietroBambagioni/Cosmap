import { describe, expect, it } from 'vitest'
import { DEFAULT_WORLD_RADIUS } from '../model/factory'
import { group, link, submap, testDoc, world } from '../model/testDoc'
import type { ProjectDoc } from '../model/types'
import { planAtlas } from './atlasPlan'

const R = DEFAULT_WORLD_RADIUS

/** Root: a gate opening the Forge's map, a plain world, a hidden one; a road and a portal down to the Forge. */
function cosmos(): ProjectDoc {
  const doc = testDoc()
  doc.metrics = [{ id: 'm-days', name: 'Travel time', unit: 'days', default: 1 }]
  doc.requirements = [{ id: 'key', name: 'Ember Key' }]
  const root = doc.maps[0]!
  root.layers.push({ id: 'off', name: 'off', visible: false, locked: false, minZoom: null, maxZoom: null })
  root.elements.push(
    group('wilds', { lore: 'Wild lands.', label: { visible: true, textStyleId: null, placement: { type: 'point', x: 0, y: -200, rotation: 0 } } }),
    world('gate', 0, 0, { name: 'Ember Gate', lore: '# The Gate', submapId: 'inner', groupId: 'wilds' }),
    world('plain', 300, 0, { name: 'Middle World', groupId: 'wilds' }),
    world('hidden', 600, 0, { name: 'Hidden', lore: 'unseen', layerId: 'off' }),
    link('road', ['root', 'gate'], ['root', 'plain'], { name: '', lore: 'An old road.', costs: { 'm-days': 2 }, requires: ['key'] }),
    link('portal', ['root', 'plain'], ['inner', 'forge']),
  )
  doc.maps.push(submap('inner', 'root', 'gate', [world('forge', 0, 0, { name: 'The Forge', lore: 'Hot.' })]))
  return doc
}

describe('planAtlas', () => {
  it('has a page per map, the root first, each with its trail', () => {
    const plan = planAtlas(cosmos())
    expect(plan.maps.map((m) => [m.map.id, m.depth, m.trail.map((t) => t.id)])).toEqual([
      ['root', 0, ['root']],
      ['inner', 1, ['root', 'inner']],
    ])
  })

  it('makes drawn worlds with lore lead to their entry, and puts an enter badge on worlds that open a map', () => {
    const [root] = planAtlas(cosmos()).maps
    expect(root!.hotspots).toEqual([
      { rect: { x: -R, y: -R, w: 2 * R, h: 2 * R }, target: { kind: 'entry', elementId: 'gate' }, label: 'Ember Gate' },
    ])
    expect(root!.badges).toEqual([{ at: { x: R * 0.72, y: R * 0.72 }, above: 0, mapId: 'inner', label: 'Enter inner' }])
  })

  it('makes a world without lore that opens a map lead into it', () => {
    const doc = cosmos()
    const gate = doc.maps[0]!.elements.find((e) => e.id === 'gate')!
    if (gate.kind === 'world') gate.lore = ''
    expect(planAtlas(doc).maps[0]!.hotspots.map((h) => h.target)).toEqual([{ kind: 'map', mapId: 'inner' }])
  })

  it('makes the door a link leaves a submap by lead to the map of its other end', () => {
    const inner = planAtlas(cosmos()).maps[1]!
    expect(inner.hotspots.map((h) => [h.target, h.label])).toEqual([
      [{ kind: 'entry', elementId: 'forge' }, 'The Forge'],
      [{ kind: 'map', mapId: 'root' }, 'Go to Middle World'],
    ])
    // the door is on the frame (radius 400, centered at 0, 0)
    const door = inner.hotspots[1]!.rect
    expect(Math.hypot(door.x + door.w / 2, door.y + door.h / 2)).toBeGreaterThan(400)
  })

  it('lists the drawn elements with lore, map by map and by title, with what the map knows of them', () => {
    const entries = planAtlas(cosmos()).entries
    // "Hidden" is on a hidden layer: left out, as the viewer leaves it out
    expect(entries.map((e) => [e.mapId, e.kind, e.title])).toEqual([
      ['root', 'World', 'Ember Gate'],
      ['root', 'Link', 'Ember Gate to Middle World'],
      ['root', 'Group', 'wilds'],
      ['inner', 'World', 'The Forge'],
    ])
    expect(entries[0]!.facts).toEqual([{ label: 'Part of', value: 'wilds' }])
    expect(entries[0]!.submap).toEqual({ id: 'inner', name: 'inner' })
    expect(entries[1]!.facts).toEqual([
      { label: 'Way', value: 'From Ember Gate to Middle World' },
      { label: 'Travel time', value: '2 days' },
      { label: 'Requires', value: 'Ember Key' },
    ])
    expect(entries[1]!.focus).toEqual({ x: 0, y: 0, w: 300, h: 0 })
  })
})
