import { circleRect, pointsRect, unionRects, type Rect } from './geometry'
import { motifReach } from './motifs'
import type { MapDoc, MapElement } from './types'

/**
 * Geometric bounds of an element in world coordinates, or null when only the
 * rendered DOM knows them (text).
 */
export function elementBounds(map: MapDoc, element: MapElement): Rect | null {
  switch (element.kind) {
    case 'world':
      return circleRect(element.center, element.radius)
    case 'ornament':
      return circleRect(element.center, element.radius + motifReach(element))
    case 'region':
      return pointsRect(element.nodes)
    case 'image': {
      const { center, width, height } = element
      const a = (element.rotation * Math.PI) / 180
      // half the box's extent along each axis once turned
      const hw = (Math.abs(Math.cos(a)) * width + Math.abs(Math.sin(a)) * height) / 2
      const hh = (Math.abs(Math.sin(a)) * width + Math.abs(Math.cos(a)) * height) / 2
      return { x: center.x - hw, y: center.y - hh, w: hw * 2, h: hh * 2 }
    }
    case 'link': {
      const ends = [element.source, element.target]
        .map((ref) => map.elements.find((e) => e.id === ref.worldId))
        .flatMap((e) => (e?.kind === 'world' ? [e.center] : []))
      return pointsRect([...ends, ...element.via])
    }
    case 'group':
      return unionRects(
        map.elements.flatMap((e) =>
          e.kind === 'world' && e.groupId === element.id ? [circleRect(e.center, e.radius)] : [],
        ),
      )
    case 'text':
      return element.placement.type === 'path' ? pointsRect(element.placement.nodes) : null
  }
}
