export type * from '../api/types.gen'

import type { MapDoc, ProjectDoc, World, Link, Group, Region, Ornament, MapImage, TextLabel } from '../api/types.gen'

export type MapElement = MapDoc['elements'][number]
export type ElementKind = MapElement['kind']
export type Fill = MapDoc['background']
export type ElementOfKind<K extends ElementKind> = Extract<MapElement, { kind: K }>
export type { ProjectDoc, World, Link, Group, Region, Ornament, MapImage, TextLabel }
/** A color, or "tint": the world's accent color. */
export type ColorRef = NonNullable<import('../api/types.gen').EmblemPart['fill']>
