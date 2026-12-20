import { newId } from './ids'
import { EMPTY_LINK_LOOK, EMPTY_TEXT_LOOK, EMPTY_WORLD_LOOK } from './styles'
import type { Fill, Group, Layer, Link, MapDoc, MapImage, MapParent, Ornament, PathNode, Point, Region, TextLabel, World } from './types'

/** Mirrors backend/src/worldmap/defaults.py. */
export const DEFAULT_LAYER_NAMES = ['Background', 'Regions', 'Links', 'Worlds', 'Labels'] as const

export function newLayer(name: string): Layer {
  return { id: newId('layer'), name, visible: true, locked: false, minZoom: null, maxZoom: null }
}

const SUBMAP_BACKGROUND: Fill = {
  type: 'radial',
  cx: 0.5,
  cy: 0.45,
  stops: [
    { offset: 0, color: '#2b3b39' },
    { offset: 1, color: '#121a1b' },
  ],
}

export function newMap(name: string, parent: MapParent | null): MapDoc {
  return {
    id: newId('map'),
    name,
    parent,
    background: SUBMAP_BACKGROUND,
    layers: DEFAULT_LAYER_NAMES.map(newLayer),
    elements: [],
  }
}

export const DEFAULT_WORLD_RADIUS = 30

export function newWorld(layerId: string, center: Point): World {
  return {
    kind: 'world',
    id: newId('w'),
    layerId,
    minZoom: null,
    maxZoom: null,
    name: 'New world',
    center,
    radius: DEFAULT_WORLD_RADIUS,
    styleId: null,
    overrides: EMPTY_WORLD_LOOK,
    emblem: null,
    label: { visible: true, variant: 'plain', dx: 0, dy: DEFAULT_WORLD_RADIUS + 18, textStyleId: null },
    lore: '',
    groupId: null,
    submapId: null,
  }
}

export function newLink(layerId: string, mapId: string, sourceId: string, targetId: string): Link {
  return {
    kind: 'link',
    id: newId('l'),
    layerId,
    minZoom: null,
    maxZoom: null,
    name: '',
    source: { mapId, worldId: sourceId },
    target: { mapId, worldId: targetId },
    direction: 'forward',
    sourceHandle: null,
    targetHandle: null,
    via: [],
    styleId: null,
    overrides: EMPTY_LINK_LOOK,
    lore: '',
    costs: {},
    requires: [],
  }
}

export function newGroup(layerId: string, name: string, labelAt: Point): Group {
  return {
    kind: 'group',
    id: newId('g'),
    layerId,
    minZoom: null,
    maxZoom: null,
    name,
    worldStyleId: null,
    halo: { color: '#9fd08a', padding: 14, blur: 10, opacity: 0.3 },
    label: { visible: true, textStyleId: null, placement: { type: 'point', x: labelAt.x, y: labelAt.y, rotation: 0 } },
    lore: '',
    submapId: null,
  }
}

export function newRegion(layerId: string, nodes: PathNode[]): Region {
  return {
    kind: 'region',
    id: newId('r'),
    layerId,
    minZoom: null,
    maxZoom: null,
    name: '',
    nodes,
    fill: { type: 'texture', preset: 'fingerprint', base: '#18201f', ink: '#3c4d4a', scale: 1, seed: 7, opacity: 0.9 },
    stroke: null,
    lore: '',
  }
}

/** An image of the SVG `href`, `width` by `height`, centred on `center`. */
export function newImage(layerId: string, center: Point, href: string, width: number, height: number): MapImage {
  return { kind: 'image', id: newId('i'), layerId, minZoom: null, maxZoom: null, href, center, width, height, rotation: 0, opacity: 1 }
}

export function newOrnament(layerId: string, center: Point, radius: number): Ornament {
  return {
    kind: 'ornament',
    id: newId('o'),
    layerId,
    minZoom: null,
    maxZoom: null,
    center,
    radius,
    startAngle: 0,
    endAngle: 360,
    spin: 0,
    stroke: {
      paint: {
        type: 'linear',
        angle: 45,
        stops: [
          { offset: 0, color: '#f3d27a' },
          { offset: 1, color: '#a8752a' },
        ],
      },
      width: 3,
      dash: null,
      opacity: 1,
    },
    doubleGap: 8,
    glow: { color: '#f2c45a', radius: 6, opacity: 0.35 },
    ticks: null,
    motif: { type: 'ring' },
  }
}

export function newText(layerId: string, at: Point): TextLabel {
  return {
    kind: 'text',
    id: newId('t'),
    layerId,
    minZoom: null,
    maxZoom: null,
    text: 'Text',
    styleId: null,
    overrides: EMPTY_TEXT_LOOK,
    placement: { type: 'point', x: at.x, y: at.y, rotation: 0 },
  }
}
