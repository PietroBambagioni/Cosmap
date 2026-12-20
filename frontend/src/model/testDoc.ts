/** Test fixtures: a small project built from the same factories the editor uses. */
import { newWorld } from './factory'
import { EMPTY_LINK_LOOK, EMPTY_TEXT_LOOK } from './styles'
import type { Group, Link, MapDoc, ProjectDoc, TextLabel, World } from './types'

export function testDoc(): ProjectDoc {
  const layer = (id: string) => ({ id, name: id, visible: true, locked: false, minZoom: null, maxZoom: null })
  const root: MapDoc = {
    id: 'root',
    name: 'Root',
    parent: null,
    background: { type: 'solid', color: '#000000' },
    layers: [layer('bg'), layer('fg')],
    elements: [],
  }
  return {
    schemaVersion: 8,
    name: 'Test',
    rootMapId: 'root',
    maps: [root],
    styles: { world: [], link: [], text: [] },
    defaults: {
      world: {
        fill: { type: 'solid', color: '#336699' },
        border: { paint: { type: 'solid', color: '#ffffff' }, width: 1, dash: null, opacity: 1 },
        glow: { color: '#ffffff', radius: 0, opacity: 0 },
        accent: '#ffffff',
        pulse: 0,
      },
      link: {
        color: '#ffffff',
        endColor: '#ffffff',
        width: 1,
        endWidth: 1,
        dash: [],
        glow: { color: '#ffffff', radius: 0, opacity: 0 },
        outline: { color: '#000000', width: 0 },
        startMarker: 'none',
        endMarker: 'arrow',
        markerColor: 'line',
        wobble: 0,
        meander: 0,
        opacity: 1,
        flow: 0,
      },
      text: {
        fontFamily: 'Cinzel',
        fontSize: 16,
        fontWeight: 400,
        italic: false,
        letterSpacing: 0,
        uppercase: false,
        color: '#ffffff',
        outline: { color: '#000000', width: 0 },
      },
    },
    metrics: [],
    requirements: [],
    views: [],
  }
}

export function world(id: string, x: number, y: number, extra: Partial<World> = {}): World {
  return { ...newWorld('fg', { x, y }), id, name: id, ...extra }
}

export function link(id: string, from: [string, string], to: [string, string], extra: Partial<Link> = {}): Link {
  return {
    kind: 'link',
    id,
    layerId: 'fg',
    minZoom: null,
    maxZoom: null,
    name: id,
    source: { mapId: from[0], worldId: from[1] },
    target: { mapId: to[0], worldId: to[1] },
    direction: 'forward',
    sourceHandle: null,
    targetHandle: null,
    via: [],
    styleId: null,
    overrides: EMPTY_LINK_LOOK,
    lore: '',
    costs: {},
    requires: [],
    ...extra,
  }
}

export function group(id: string, extra: Partial<Group> = {}): Group {
  return {
    kind: 'group',
    id,
    layerId: 'fg',
    minZoom: null,
    maxZoom: null,
    name: id,
    worldStyleId: null,
    halo: null,
    label: { visible: true, textStyleId: null, placement: { type: 'point', x: 0, y: 0, rotation: 0 } },
    lore: '',
    submapId: null,
    ...extra,
  }
}

export function text(id: string, placement: TextLabel['placement']): TextLabel {
  return {
    kind: 'text',
    id,
    layerId: 'fg',
    minZoom: null,
    maxZoom: null,
    text: id,
    styleId: null,
    overrides: EMPTY_TEXT_LOOK,
    placement,
  }
}

export function submap(id: string, parentMap: string, parentElement: string, elements: MapDoc['elements']): MapDoc {
  return {
    id,
    name: id,
    parent: { mapId: parentMap, elementId: parentElement, frame: { center: { x: 0, y: 0 }, radius: 400 } },
    background: { type: 'solid', color: '#000000' },
    layers: [{ id: 'fg', name: 'fg', visible: true, locked: false, minZoom: null, maxZoom: null }],
    elements,
  }
}
