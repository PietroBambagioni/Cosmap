/** Pure parts of the PNG export: sizes, font face selection. */
import type { Rect } from '../model/geometry'

/** Browsers refuse canvases larger than this on a side (and about this squared in area). */
export const MAX_SIDE = 16384

export interface PngSize {
  width: number
  height: number
  /** The scale actually used: the requested one, reduced to fit MAX_SIDE. */
  scale: number
  capped: boolean
}

export function pngSize(area: Rect, requestedScale: number): PngSize {
  const longest = Math.max(area.w, area.h, 1)
  const scale = Math.min(requestedScale, MAX_SIDE / longest)
  return {
    width: Math.max(1, Math.round(area.w * scale)),
    height: Math.max(1, Math.round(area.h * scale)),
    scale,
    capped: scale < requestedScale,
  }
}

/** The drawn content plus a margin for glows and outlines; a default sheet for an empty map. */
export function exportArea(content: Rect | null): Rect {
  if (!content || content.w <= 0 || content.h <= 0) return { x: -400, y: -300, w: 800, h: 600 }
  const m = Math.max(40, 0.05 * Math.max(content.w, content.h))
  return { x: content.x - m, y: content.y - m, w: content.w + 2 * m, h: content.h + 2 * m }
}

/** "'Cormorant Garamond', serif" -> "Cormorant Garamond" */
export function primaryFamily(fontFamily: string): string {
  return (fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '')
}

/** Whether a CSS unicode-range (empty = everything) includes a code point. */
export function rangeIncludes(unicodeRange: string, codePoint: number): boolean {
  if (!unicodeRange.trim()) return true
  return unicodeRange.split(',').some((part) => {
    const m = /^\s*U\+([0-9A-F?]+)(?:-([0-9A-F]+))?\s*$/i.exec(part)
    if (!m) return false
    const lo = parseInt(m[1]!.replace(/\?/g, '0'), 16)
    const hi = m[2] ? parseInt(m[2], 16) : m[1]!.includes('?') ? parseInt(m[1]!.replace(/\?/g, 'F'), 16) : lo
    return codePoint >= lo && codePoint <= hi
  })
}

/** Faces for Latin text: the basic subset (it has "A") and the extended one (it has "Ā"). */
export function isLatinFace(unicodeRange: string): boolean {
  return rangeIncludes(unicodeRange, 0x41) || rangeIncludes(unicodeRange, 0x100)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}
