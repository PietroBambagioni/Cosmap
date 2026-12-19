import type { Layer } from './types'

interface ZoomRange {
  minZoom: number | null
  maxZoom: number | null
}

export function inZoomRange(item: ZoomRange, zoom: number): boolean {
  return (item.minZoom === null || zoom >= item.minZoom) && (item.maxZoom === null || zoom <= item.maxZoom)
}

/**
 * Whether an element is drawn. Hidden layers are never drawn; zoom ranges
 * are ignored when the editor asks to show every zoom level.
 */
export function isShown(layer: Layer, element: ZoomRange, zoom: number, ignoreZoom: boolean): boolean {
  if (!layer.visible) return false
  return ignoreZoom || (inZoomRange(layer, zoom) && inZoomRange(element, zoom))
}
