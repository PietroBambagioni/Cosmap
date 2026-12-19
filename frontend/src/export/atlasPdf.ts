/**
 * The PDF atlas, written with pdf-lib: a page per map (its image, a header with the trail of maps leading to it, enter
 * badges, clickable worlds and doors), then the lore pages, and bookmarks that follow the map tree. It runs without a
 * DOM: the map images come in already rendered, the fonts as bytes.
 */
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, PDFHexString, PDFName, rgb, type PDFArray, type PDFFont, type PDFPage, type PDFRef, type RGB } from 'pdf-lib'
import type { Rect } from '../model/geometry'
import type { Point, ProjectDoc } from '../model/types'
import type { AtlasPlan, MapPlan, Target } from './atlasPlan'
import { loreBlocks, type Block, type RunStyle } from './loreBlocks'
import { fallbackSpans, wrap, type CharacterSet, type StyledText } from './pdfText'

export interface RenderedMap {
  mapId: string
  jpeg: Uint8Array
  /** The part of the map the image shows, in map coordinates. */
  area: Rect
  /** The color about the map, behind its header. */
  edge: string
}

/** One face as font files that each hold part of its characters: Latin first, then Latin Extended. */
export type FontFiles = readonly Uint8Array[]

export interface AtlasFonts {
  /** Titles and headers: Cinzel. */
  display: FontFiles
  /** Lore text: Cormorant Garamond. */
  regular: FontFiles
  italic: FontFiles
  bold: FontFiles
  boldItalic: FontFiles
}

/** The long side of a map page: A3's, in points. */
const MAP_LONG_SIDE = 1190.55
const HEADER = 28
const A4: [number, number] = [595.28, 841.89]
const MARGIN = { top: 70, bottom: 64, side: 64 }
const LEADING = 1.32

const PARCHMENT = rgb(0.953, 0.918, 0.839)
const INK = rgb(0.165, 0.129, 0.094)
const ACCENT = rgb(0.49, 0.33, 0.18)
const MUTED = rgb(0.42, 0.36, 0.3)
const LIGHT = rgb(0.925, 0.89, 0.796)
const DIM_LIGHT = rgb(0.7, 0.66, 0.58)
const BADGE = rgb(0.063, 0.094, 0.102)

/** x1, y1, x2, y2 in page coordinates. */
type Box = [number, number, number, number]

/** Where a link leads: a map, a lore entry, the lore, or a part of a map. */
type LinkTarget = Target | { kind: 'lore' } | { kind: 'focus'; mapId: string; rect: Rect | null }

interface PendingLink {
  page: PDFPage
  box: Box
  label: string
  target: LinkTarget
}

/** Text drawn in a page, with the ink it was drawn in: links find their words by it. */
interface Placed {
  page: PDFPage
  ink: Ink
  box: Box
}

/** A place in a page, for links and bookmarks into it. */
interface Spot {
  page: PDFPage
  y: number
}

interface MapPage {
  page: PDFPage
  /** Map coordinates to page coordinates. */
  toPage: (p: Point) => Point
  width: number
  height: number
}

interface Lore {
  pages: PDFPage[]
  entries: Map<string, Spot>
  sections: { name: string; spot: Spot }[]
}

/** A face split over font files, drawing each character with the first file that has it. */
class Face {
  private readonly fonts: PDFFont[]
  private readonly sets: CharacterSet[]

  constructor(fonts: PDFFont[]) {
    this.fonts = fonts
    this.sets = fonts.map((f) => {
      const set = new Set(f.getCharacterSet())
      return { has: (cp: number) => set.has(cp) }
    })
  }

  width(text: string, size: number): number {
    return fallbackSpans(text, this.sets).reduce((w, s) => w + this.fonts[s.font]!.widthOfTextAtSize(s.text, size), 0)
  }

  /** Draws `text` with its baseline at `y`; returns where it ends. */
  draw(page: PDFPage, text: string, x: number, y: number, size: number, color: RGB): number {
    for (const s of fallbackSpans(text, this.sets)) {
      const font = this.fonts[s.font]!
      page.drawText(s.text, { x, y, size, font, color })
      x += font.widthOfTextAtSize(s.text, size)
    }
    return x
  }
}

/** A face at a size and color. Wrapped text merges pieces by ink identity: a copy never merges with its original. */
interface Ink {
  face: Face
  size: number
  color: RGB
}

interface Inks {
  kicker: Ink
  bookTitle: Ink
  section: Ink
  kind: Ink
  title: Ink
  heading: Ink
  factLabel: Ink
  link: Ink
  linkSeparator: Ink
  footer: Ink
  body: { regular: Ink; italic: Ink; bold: Ink; boldItalic: Ink }
}

export async function writeAtlas(doc: ProjectDoc, plan: AtlasPlan, rendered: readonly RenderedMap[], fonts: AtlasFonts): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(doc.name, { showInWindowTitleBar: true })
  pdf.setCreator('Worldmap')
  pdf.setProducer('Worldmap')
  const face = async (files: FontFiles) => new Face(await Promise.all(files.map((f) => pdf.embedFont(f, { subset: true }))))
  const display = await face(fonts.display)
  const italic = await face(fonts.italic)
  const body = { regular: await face(fonts.regular), italic, bold: await face(fonts.bold), boldItalic: await face(fonts.boldItalic) }
  const inks: Inks = {
    kicker: { face: display, size: 9, color: ACCENT },
    bookTitle: { face: display, size: 22, color: INK },
    section: { face: display, size: 15, color: INK },
    kind: { face: display, size: 7.5, color: ACCENT },
    title: { face: display, size: 13, color: INK },
    heading: { face: display, size: 11.5, color: INK },
    factLabel: { face: italic, size: 11.5, color: MUTED },
    link: { face: italic, size: 10.5, color: ACCENT },
    linkSeparator: { face: italic, size: 10.5, color: MUTED },
    footer: { face: italic, size: 9, color: MUTED },
    body: {
      regular: { face: body.regular, size: 11.5, color: INK },
      italic: { face: body.italic, size: 11.5, color: INK },
      bold: { face: body.bold, size: 11.5, color: INK },
      boldItalic: { face: body.boldItalic, size: 11.5, color: INK },
    },
  }

  const links: PendingLink[] = []
  const images = new Map(rendered.map((r) => [r.mapId, r]))
  const mapPages = new Map<string, MapPage>()
  for (const mapPlan of plan.maps) {
    const image = images.get(mapPlan.map.id)
    if (!image) throw new Error(`the map "${mapPlan.map.name}" was not rendered`)
    mapPages.set(mapPlan.map.id, await mapPage(pdf, mapPlan, image, display, links, plan.entries.length > 0))
  }
  const lore = plan.entries.length > 0 ? writeLore(pdf, doc, plan, inks, links) : null

  // every page exists now: links can point anywhere
  const fit = (page: PDFPage) => pdf.context.obj([page.ref, 'Fit'])
  const at = (spot: Spot) => pdf.context.obj([spot.page.ref, 'XYZ', null, spot.y, null])
  const resolve = (target: LinkTarget): PDFArray | null => {
    switch (target.kind) {
      case 'map': {
        const m = mapPages.get(target.mapId)
        return m ? fit(m.page) : null
      }
      case 'entry': {
        const spot = lore?.entries.get(target.elementId)
        return spot ? at(spot) : null
      }
      case 'lore':
        return lore ? fit(lore.pages[0]!) : null
      case 'focus': {
        const m = mapPages.get(target.mapId)
        if (!m) return null
        return target.rect ? pdf.context.obj([m.page.ref, 'FitR', ...focusBox(target.rect, m)]) : fit(m.page)
      }
    }
  }
  for (const link of links) {
    const dest = resolve(link.target)
    if (dest) addLink(pdf, link.page, link.box, dest, link.label)
  }

  const mapItems = outlineTree(plan.maps.map((m) => ({ depth: m.depth, item: { title: m.map.name || 'Unnamed map', dest: fit(mapPages.get(m.map.id)!.page), children: [] } })))
  const loreItem: OutlineItem[] = lore
    ? [{ title: 'Lore', dest: fit(lore.pages[0]!), children: lore.sections.map((s) => ({ title: s.name, dest: at(s.spot), children: [] })) }]
    : []
  writeOutline(pdf, [...mapItems, ...loreItem])
  return pdf.save()
}

/** A map page: the image, a header with the trail of maps, enter badges; its links go to `links`. */
async function mapPage(pdf: PDFDocument, plan: MapPlan, image: RenderedMap, display: Face, links: PendingLink[], hasLore: boolean): Promise<MapPage> {
  const embedded = await pdf.embedJpg(image.jpeg)
  const { area } = image
  const k = MAP_LONG_SIDE / Math.max(area.w, area.h)
  const width = area.w * k
  const height = area.h * k
  const page = pdf.addPage([width, height + HEADER])
  const edge = hexColor(image.edge)
  page.drawRectangle({ x: 0, y: 0, width, height: height + HEADER, color: edge })
  page.drawImage(embedded, { x: 0, y: 0, width, height })
  const toPage = (p: Point): Point => ({ x: (p.x - area.x) * k, y: height - (p.y - area.y) * k })

  for (const h of plan.hotspots) links.push({ page, box: rectBox(h.rect, toPage), label: h.label, target: h.target })

  // the header: the trail of maps from the root, each leading back up, and the lore at the right
  const [bright, dim] = luminance(edge) < 0.5 ? [LIGHT, DIM_LIGHT] : [INK, MUTED]
  const size = 10.5
  const baseline = height + (HEADER - size) / 2 + 1.5
  const band = (x1: number, x2: number): Box => [x1, height + 4, x2, height + HEADER - 4]
  const separator = '   ›   '
  const name = (m: { name: string }) => m.name || 'Unnamed map'
  const loreWidth = hasLore ? display.width('Lore', size) + 24 : 0
  // keep the trail on one line: the nearer maps matter more, so the root goes first
  let trail = plan.trail
  const trailWidth = () => trail.reduce((w, m, i) => w + display.width(name(m), size) + (i > 0 ? display.width(separator, size) : 0), 0)
  while (trail.length > 1 && trailWidth() > width - 28 - loreWidth) trail = trail.slice(1)
  let x = 14
  trail.forEach((m, i) => {
    if (i > 0) x = display.draw(page, separator, x, baseline, size, dim)
    const current = i === trail.length - 1
    const start = x
    x = display.draw(page, name(m), x, baseline, size, current ? bright : dim)
    if (!current) links.push({ page, box: band(start - 2, x + 2), label: `Back to ${name(m)}`, target: { kind: 'map', mapId: m.id } })
  })
  if (hasLore) {
    const lx = width - 14 - display.width('Lore', size)
    display.draw(page, 'Lore', lx, baseline, size, dim)
    links.push({ page, box: band(lx - 4, width - 10), label: 'Lore', target: { kind: 'lore' } })
  }

  for (const badge of plan.badges) {
    const p = toPage(badge.at)
    const c = { x: p.x, y: p.y + badge.above }
    page.drawCircle({ x: c.x, y: c.y, size: 7, color: BADGE, borderColor: LIGHT, borderWidth: 1.1 })
    page.drawSvgPath('M -3.2 -1.4 L 0 1.9 L 3.2 -1.4', { x: c.x, y: c.y, borderColor: LIGHT, borderWidth: 1.3 })
    links.push({ page, box: [c.x - 9, c.y - 9, c.x + 9, c.y + 9], label: badge.label, target: { kind: 'map', mapId: badge.mapId } })
  }
  return { page, toPage, width, height }
}

/** The lore pages: an entry for each element with lore, map by map. Their links go to `links`. */
function writeLore(pdf: PDFDocument, doc: ProjectDoc, plan: AtlasPlan, inks: Inks, links: PendingLink[]): Lore {
  const pages: PDFPage[] = []
  const entries = new Map<string, Spot>()
  const sections: Lore['sections'] = []
  const left = MARGIN.side
  const width = A4[0] - 2 * MARGIN.side
  let page!: PDFPage
  let y = 0

  const newPage = () => {
    page = pdf.addPage(A4)
    page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: PARCHMENT })
    pages.push(page)
    y = A4[1] - MARGIN.top
  }
  /** Room for `height` more points on this page, or a new page. */
  const ensure = (height: number) => {
    if (y - height < MARGIN.bottom) newPage()
  }
  const lineHeight = (ink: Ink) => ink.size * LEADING

  /** `runs` as wrapped lines from the cursor down, with quote bars at `bars`; returns where each piece went. */
  const lines = (runs: StyledText<Ink>[], x: number, w: number, bars: readonly number[] = []): Placed[] => {
    const placed: Placed[] = []
    for (const line of wrap(runs, w, (text, ink) => ink.face.width(text, ink.size))) {
      const lh = Math.max(lineHeight(runs[0]?.face ?? inks.body.regular), ...line.pieces.map((p) => lineHeight(p.face)))
      ensure(lh)
      const baseline = y - lh * 0.76
      for (const p of line.pieces) {
        p.face.face.draw(page, p.text, x + p.x, baseline, p.face.size, p.face.color)
        placed.push({ page, ink: p.face, box: [x + p.x, baseline - p.face.size * 0.3, x + p.x + p.width, baseline + p.face.size * 0.85] })
      }
      for (const bx of bars) page.drawLine({ start: { x: bx, y }, end: { x: bx, y: y - lh }, thickness: 1, color: ACCENT, opacity: 0.45 })
      y -= lh
    }
    return placed
  }

  /** `runs` one after another on one baseline, from `x`, unwrapped. */
  const drawRuns = (runs: readonly StyledText<Ink>[], x: number, baseline: number): Placed[] =>
    runs.map((r) => {
      const start = x
      x = r.face.face.draw(page, r.text, x, baseline, r.face.size, r.face.color)
      return { page, ink: r.face, box: [start, baseline - r.face.size * 0.3, x, baseline + r.face.size * 0.85] }
    })

  const bodyInk = (s: RunStyle) => (s.bold ? (s.italic ? inks.body.boldItalic : inks.body.bold) : s.italic ? inks.body.italic : inks.body.regular)

  const blocks = (list: readonly Block[], x: number, w: number, bars: readonly number[]) => {
    list.forEach((block, i) => {
      if (i > 0) y -= 5
      switch (block.type) {
        case 'heading':
          y -= 3
          // a heading stays with the line after it
          ensure(lineHeight(inks.heading) + lineHeight(inks.body.regular))
          lines(block.runs.map((r) => ({ text: r.text, face: inks.heading })), x, w, bars)
          break
        case 'paragraph':
          lines(block.runs.map((r) => ({ text: r.text, face: bodyInk(r) })), x, w, bars)
          break
        case 'list': {
          const indent = 18
          const marker = inks.body.regular
          block.items.forEach((item, n) => {
            if (n > 0) y -= 2
            const lh = lineHeight(marker)
            ensure(lh)
            const text = block.ordered ? `${block.start + n}.` : '•'
            marker.face.draw(page, text, x + indent - 6 - marker.face.width(text, marker.size), y - lh * 0.76, marker.size, marker.color)
            if (item.length === 0) y -= lh
            else blocks(item, x + indent, w - indent, bars)
          })
          break
        }
        case 'quote':
          blocks(block.blocks, x + 14, w - 14, [...bars, x + 4])
          break
        case 'rule':
          ensure(14)
          y -= 7
          page.drawLine({ start: { x: x + w / 2 - 30, y }, end: { x: x + w / 2 + 30, y }, thickness: 0.6, color: MUTED })
          y -= 7
          break
      }
    })
  }

  newPage()
  lines([{ text: 'LORE', face: inks.kicker }], left, width)
  y -= 2
  lines([{ text: doc.name, face: inks.bookTitle }], left, width)
  y -= 18

  for (const m of plan.maps) {
    const list = plan.entries.filter((e) => e.mapId === m.map.id)
    if (list.length === 0) continue
    if (sections.length > 0) y -= 16
    // a section heading stays with the start of its first entry
    ensure(lineHeight(inks.section) + 90)
    const name = m.map.name || 'Unnamed map'
    sections.push({ name, spot: { page, y: y + 6 } })
    lines([{ text: name, face: inks.section }], left, width)
    y -= 4
    page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: 0.7, color: ACCENT, opacity: 0.6 })
    y -= 16

    for (const entry of list) {
      // each link its own ink, so its words are placed apart from the others'
      const show: Ink = { ...inks.link }
      const enter: Ink = { ...inks.link }
      const linkRuns: StyledText<Ink>[] = [{ text: 'Show on the map', face: show }]
      if (entry.submap) linkRuns.push({ text: '  ·  ', face: inks.linkSeparator }, { text: `Enter ${entry.submap.name || 'the submap'}`, face: enter })
      const addLinks = (placed: readonly Placed[]) => {
        for (const p of placed) {
          if (p.ink === show) links.push({ page: p.page, box: p.box, label: 'Show on the map', target: { kind: 'focus', mapId: entry.mapId, rect: entry.focus } })
          else if (p.ink === enter && entry.submap) links.push({ page: p.page, box: p.box, label: `Enter ${entry.submap.name}`, target: { kind: 'map', mapId: entry.submap.id } })
        }
      }

      const kind = entry.kind.toUpperCase()
      const linksWidth = linkRuns.reduce((w, r) => w + r.face.face.width(r.text, r.face.size), 0)
      // the links go at the right of the kind, unless they are too long to
      const inline = linksWidth <= width - inks.kind.face.width(kind, inks.kind.size) - 24
      const lh = lineHeight(inks.link)
      ensure(lh + lineHeight(inks.title) + 2 * lineHeight(inks.body.regular))
      entries.set(entry.elementId, { page, y: y + 6 })
      const baseline = y - lh * 0.76
      inks.kind.face.draw(page, kind, left, baseline, inks.kind.size, inks.kind.color)
      if (inline) addLinks(drawRuns(linkRuns, left + width - linksWidth, baseline))
      y -= lh
      lines([{ text: entry.title, face: inks.title }], left, width)
      y -= 3
      for (const fact of entry.facts) lines([{ text: `${fact.label}  `, face: inks.factLabel }, { text: fact.value, face: inks.body.regular }], left, width)
      if (entry.facts.length > 0) y -= 4
      blocks(loreBlocks(entry.lore), left, width, [])
      if (!inline) {
        y -= 4
        addLinks(lines(linkRuns, left, width))
      }
      y -= 16
    }
  }

  const first = plan.maps.length + 1
  pages.forEach((p, i) => {
    const text = String(first + i)
    inks.footer.face.draw(p, text, (A4[0] - inks.footer.face.width(text, inks.footer.size)) / 2, 34, inks.footer.size, inks.footer.color)
  })
  return { pages, entries, sections }
}

function rectBox(r: Rect, toPage: (p: Point) => Point): Box {
  const a = toPage({ x: r.x, y: r.y })
  const b = toPage({ x: r.x + r.w, y: r.y + r.h })
  return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)]
}

/** The part of a map page to zoom to for `rect`: never closer than a sixth of the page, and within it. */
function focusBox(rect: Rect, m: MapPage): Box {
  const [x1, y1, x2, y2] = rectBox(rect, m.toPage)
  const w = Math.min(m.width, Math.max(x2 - x1, m.width / 6))
  const h = Math.min(m.height, Math.max(y2 - y1, m.height / 6))
  const cx = Math.min(Math.max((x1 + x2) / 2, w / 2), m.width - w / 2)
  const cy = Math.min(Math.max((y1 + y2) / 2, h / 2), m.height - h / 2)
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]
}

function addLink(pdf: PDFDocument, page: PDFPage, box: Box, dest: PDFArray, label: string): void {
  const annot = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: box, Border: [0, 0, 0], Dest: dest, Contents: PDFHexString.fromText(label) })
  page.node.addAnnot(pdf.context.register(annot))
}

interface OutlineItem {
  title: string
  dest: PDFArray
  children: OutlineItem[]
}

/** Nests items listed parents first, each with its depth (as the map tree lists maps). */
function outlineTree(list: readonly { depth: number; item: OutlineItem }[]): OutlineItem[] {
  const roots: OutlineItem[] = []
  const stack: { depth: number; item: OutlineItem }[] = []
  for (const entry of list) {
    while (stack.length > 0 && stack.at(-1)!.depth >= entry.depth) stack.pop()
    ;(stack.at(-1)?.item.children ?? roots).push(entry.item)
    stack.push(entry)
  }
  return roots
}

function writeOutline(pdf: PDFDocument, items: readonly OutlineItem[]): void {
  if (items.length === 0) return
  const root = pdf.context.nextRef()
  const { first, last, count } = writeOutlineItems(pdf, root, items)
  pdf.context.assign(root, pdf.context.obj({ Type: 'Outlines', First: first, Last: last, Count: count }))
  pdf.catalog.set(PDFName.of('Outlines'), root)
  pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'))
}

/** Writes sibling bookmarks under `parent`, all open; returns the first, the last and how many show. */
function writeOutlineItems(pdf: PDFDocument, parent: PDFRef, items: readonly OutlineItem[]): { first: PDFRef; last: PDFRef; count: number } {
  const refs = items.map(() => pdf.context.nextRef())
  let count = items.length
  items.forEach((item, i) => {
    const children = item.children.length > 0 ? writeOutlineItems(pdf, refs[i]!, item.children) : null
    if (children) count += children.count
    pdf.context.assign(
      refs[i]!,
      pdf.context.obj({
        Title: PDFHexString.fromText(item.title),
        Parent: parent,
        Dest: item.dest,
        ...(i > 0 ? { Prev: refs[i - 1]! } : {}),
        ...(i < items.length - 1 ? { Next: refs[i + 1]! } : {}),
        ...(children ? { First: children.first, Last: children.last, Count: children.count } : {}),
      }),
    )
  })
  return { first: refs[0]!, last: refs.at(-1)!, count }
}

function hexColor(hex: string): RGB {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex)
  return m ? rgb(parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255) : rgb(0, 0, 0)
}

function luminance(c: RGB): number {
  return 0.2126 * c.red + 0.7152 * c.green + 0.0722 * c.blue
}
