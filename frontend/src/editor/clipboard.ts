import type { MapElement } from '../model/types'

/** In-memory clipboard for elements, shared by every map of the open project. */
let copied: MapElement[] = []
let pasteCount = 0

export function copyElements(elements: MapElement[]): void {
  copied = elements
  pasteCount = 0
}

export function clipboardElements(): { elements: MapElement[]; offset: number } {
  pasteCount += 1
  return { elements: copied, offset: 20 * pasteCount }
}
