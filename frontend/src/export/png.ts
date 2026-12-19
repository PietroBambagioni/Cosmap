/**
 * PNG export of the map on screen: the drawn SVG (what is visible at the current zoom) is cloned
 * into a standalone SVG with its fonts embedded, drawn onto a canvas at the requested scale and encoded.
 */
import type { Rect } from '../model/geometry'
import { bytesToBase64, exportArea, isLatinFace, primaryFamily, type PngSize } from './pngMath'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** The canvas parts that belong in an export (set in Canvas.tsx). */
function exportParts(svg: SVGSVGElement): { group: SVGGElement; content: SVGGElement } {
  const group = svg.querySelector<SVGGElement>('[data-export]')
  const content = svg.querySelector<SVGGElement>('[data-export-content]')
  if (!group || !content) throw new Error('nothing to export: the map is not drawn')
  return { group, content }
}

/** The area an export of the map on screen covers, in map units. */
export function measureExport(svg: SVGSVGElement): Rect {
  const box = exportParts(svg).content.getBBox()
  return exportArea({ x: box.x, y: box.y, w: box.width, h: box.height })
}

interface UsedFace {
  family: string
  weight: string
  style: string
}

function usedFaces(group: SVGGElement): UsedFace[] {
  const faces = new Map<string, UsedFace>()
  for (const text of group.querySelectorAll('text')) {
    const cs = getComputedStyle(text)
    const face = { family: primaryFamily(cs.fontFamily), weight: cs.fontWeight, style: cs.fontStyle === 'italic' ? 'italic' : 'normal' }
    faces.set(`${face.family}|${face.weight}|${face.style}`, face)
  }
  return [...faces.values()]
}

function fontFaceRules(): { rule: CSSFontFaceRule; base: string }[] {
  const out: { rule: CSSFontFaceRule; base: string }[] = []
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue // a cross-origin sheet: not ours
    }
    for (const rule of rules) if (rule instanceof CSSFontFaceRule) out.push({ rule, base: sheet.href ?? document.baseURI })
  }
  return out
}

/** @font-face rules for the faces in use, with their woff2 files inlined so the standalone SVG can draw them. */
async function embeddedFonts(faces: readonly UsedFace[]): Promise<string> {
  const wanted = new Set(faces.map((f) => `${f.family}|${f.weight}|${f.style}`))
  const css: string[] = []
  for (const { rule, base } of fontFaceRules()) {
    const s = rule.style
    const family = primaryFamily(s.getPropertyValue('font-family'))
    const weight = s.getPropertyValue('font-weight') || '400'
    const style = s.getPropertyValue('font-style') || 'normal'
    const range = s.getPropertyValue('unicode-range')
    if (!wanted.has(`${family}|${weight}|${style}`) || !isLatinFace(range)) continue
    const url = /url\(\s*["']?([^"')]+\.woff2[^"')]*|data:font\/woff2[^"')]*)["']?\s*\)/.exec(s.getPropertyValue('src'))?.[1]
    if (!url) continue
    const data = url.startsWith('data:') ? url : await inline(new URL(url, base).href)
    css.push(
      `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};` +
        (range ? `unicode-range:${range};` : '') +
        `src:url(${data}) format("woff2")}`,
    )
  }
  return css.join('\n')
}

async function inline(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`could not load font ${url}: HTTP ${response.status}`)
  return `data:font/woff2;base64,${bytesToBase64(new Uint8Array(await response.arrayBuffer()))}`
}

/** The map as a standalone SVG document covering `area`. */
export async function standaloneSvg(svg: SVGSVGElement, area: Rect, background: string, size: PngSize): Promise<string> {
  const { group } = exportParts(svg)
  const doc = document.implementation.createDocument(SVG_NS, 'svg', null)
  const root = doc.documentElement
  root.setAttribute('width', String(size.width))
  root.setAttribute('height', String(size.height))
  root.setAttribute('viewBox', `${area.x} ${area.y} ${area.w} ${area.h}`)
  const style = doc.createElementNS(SVG_NS, 'style')
  style.textContent = await embeddedFonts(usedFaces(group))
  root.appendChild(style)
  const backdrop = doc.createElementNS(SVG_NS, 'rect')
  for (const [k, v] of Object.entries({ x: area.x, y: area.y, width: area.w, height: area.h, fill: background })) backdrop.setAttribute(k, String(v))
  root.appendChild(backdrop)
  root.appendChild(doc.importNode(group, true))
  return new XMLSerializer().serializeToString(doc)
}

/** An encoding the browser's canvas can write: PNG, or JPEG at a quality from 0 to 1. */
export type ImageFormat = { type: 'image/png' } | { type: 'image/jpeg'; quality: number }

/** Render a drawn map (see exportParts) to an image blob of `size`. */
export async function renderImage(
  svg: SVGSVGElement,
  area: Rect,
  background: string,
  size: PngSize,
  format: ImageFormat = { type: 'image/png' },
): Promise<Blob> {
  const markup = await standaloneSvg(svg, area, background, size)
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('this browser cannot draw a canvas that large')
    ctx.drawImage(image, 0, 0, size.width, size.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('the browser could not encode the image (too large?)'))),
        format.type,
        format.type === 'image/jpeg' ? format.quality : undefined,
      ),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function fileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'worldmap'
  )
}
