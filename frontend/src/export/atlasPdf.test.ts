/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { link, submap, testDoc, world } from '../model/testDoc'
import type { ProjectDoc } from '../model/types'
import { planAtlas } from './atlasPlan'
import { writeAtlas, type AtlasFonts, type RenderedMap } from './atlasPdf'

/** The bundled fonts, read as the browser would fetch them. */
function fonts(): AtlasFonts {
  const files = (family: string, face: string) =>
    ['latin', 'latin-ext'].map((subset) => new Uint8Array(readFileSync(join(process.cwd(), 'node_modules/@fontsource', family, 'files', `${family}-${subset}-${face}.woff`))))
  return {
    display: files('cinzel', '600-normal'),
    regular: files('cormorant-garamond', '500-normal'),
    italic: files('cormorant-garamond', '500-italic'),
    bold: files('cormorant-garamond', '700-normal'),
    boldItalic: files('cormorant-garamond', '700-italic'),
  }
}

/** Just enough of a JPEG for the writer, which reads its size and colors and copies the rest: a 4 by 3 RGB frame. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x03, 0x00, 0x04, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9])

function cosmos(): ProjectDoc {
  const doc = testDoc()
  doc.name = 'The Cosmos'
  const root = doc.maps[0]!
  root.name = 'Root map'
  root.elements.push(
    world('gate', 0, 0, { name: 'Ember Gate', lore: '# The Gate\n\nIt *burns*. Ōmen → Ω', submapId: 'inner' }),
    world('plain', 300, 0, { name: 'Middle World' }),
    link('portal', ['root', 'plain'], ['inner', 'forge']),
  )
  doc.maps.push(submap('inner', 'root', 'gate', [world('forge', 0, 0, { name: 'The Forge', lore: '- hot\n- loud' })]))
  doc.maps[1]!.name = 'Inside the Gate'
  return doc
}

function rendered(doc: ProjectDoc): RenderedMap[] {
  return doc.maps.map((m) => ({ mapId: m.id, jpeg: JPEG, area: { x: -500, y: -400, w: 1000, h: 800 }, edge: '#101820' }))
}

async function atlas(doc = cosmos()): Promise<PDFDocument> {
  return PDFDocument.load(await writeAtlas(doc, planAtlas(doc), rendered(doc), fonts()))
}

/** The links of a page: what each says, the page it leads to, and how it shows it. */
function links(pdf: PDFDocument, pageIndex: number): { label: string; page: number; view: string }[] {
  const pages = pdf.getPages()
  const annots = pages[pageIndex]!.node.Annots()
  return (annots?.asArray() ?? []).map((ref) => {
    const annot = pdf.context.lookup(ref, PDFDict)
    const dest = annot.lookup(PDFName.of('Dest'), PDFArray)
    return {
      label: annot.lookup(PDFName.of('Contents'), PDFHexString).decodeText(),
      page: pages.findIndex((p) => p.ref === (dest.get(0) as PDFRef)),
      view: (dest.get(1) as PDFName).decodeText(),
    }
  })
}

/** The bookmarks, depth first, indented by level. */
function outline(pdf: PDFDocument): string[] {
  const out: string[] = []
  const walk = (ref: PDFRef | undefined, depth: number) => {
    for (let item = ref ? pdf.context.lookup(ref, PDFDict) : undefined; item; ) {
      out.push(`${'  '.repeat(depth)}${item.lookup(PDFName.of('Title'), PDFHexString).decodeText()}`)
      walk(item.get(PDFName.of('First')) as PDFRef | undefined, depth + 1)
      const next = item.get(PDFName.of('Next')) as PDFRef | undefined
      item = next ? pdf.context.lookup(next, PDFDict) : undefined
    }
  }
  const root = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict)
  walk(root.get(PDFName.of('First')) as PDFRef, 0)
  return out
}

describe('writeAtlas', () => {
  it('has a page per map, at A3 size with a header, then the lore on A4', async () => {
    const pdf = await atlas()
    expect(pdf.getTitle()).toBe('The Cosmos')
    expect(pdf.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([
      [1191, 980],
      [1191, 980],
      [595, 842],
    ])
  })

  it('links worlds to their lore, enter badges to submaps, and the header to the lore', async () => {
    expect(links(await atlas(), 0)).toEqual([
      { label: 'Ember Gate', page: 2, view: 'XYZ' },
      { label: 'Lore', page: 2, view: 'Fit' },
      { label: 'Enter Inside the Gate', page: 1, view: 'Fit' },
    ])
  })

  it('links a submap back up through its header, and out through its doors', async () => {
    expect(links(await atlas(), 1)).toEqual([
      { label: 'The Forge', page: 2, view: 'XYZ' },
      { label: 'Go to Middle World', page: 0, view: 'Fit' },
      { label: 'Back to Root map', page: 0, view: 'Fit' },
      { label: 'Lore', page: 2, view: 'Fit' },
    ])
  })

  it('links each lore entry to its place on its map, zoomed in, and into the map it opens', async () => {
    const pdf = await atlas()
    expect(links(pdf, 2)).toEqual([
      { label: 'Show on the map', page: 0, view: 'FitR' },
      { label: 'Enter Inside the Gate', page: 1, view: 'Fit' },
      { label: 'Show on the map', page: 1, view: 'FitR' },
    ])
    // the world (radius 30, at the center of the map) with four times its radius about it: 240 of the map's 1000
    // units across, so 286 of the page's 1191 points, centered where the world is
    const annot = pdf.context.lookup(pdf.getPages()[2]!.node.Annots()!.get(0), PDFDict)
    const box = annot.lookup(PDFName.of('Dest'), PDFArray).asArray().slice(2).map((n) => Math.round((n as PDFNumber).asNumber()))
    expect(box).toEqual([452, 333, 738, 619])
  })

  it('has bookmarks for the map tree and the lore of each map', async () => {
    expect(outline(await atlas())).toEqual(['Root map', '  Inside the Gate', 'Lore', '  Root map', '  Inside the Gate'])
  })

  it('has no lore pages, nor links to them, when nothing has lore', async () => {
    const doc = cosmos()
    for (const m of doc.maps) for (const e of m.elements) if (e.kind === 'world') e.lore = ''
    const pdf = await atlas(doc)
    expect(pdf.getPageCount()).toBe(2)
    expect(links(pdf, 0)).toEqual([
      { label: 'Ember Gate', page: 1, view: 'Fit' },
      { label: 'Enter Inside the Gate', page: 1, view: 'Fit' },
    ])
    expect(outline(pdf)).toEqual(['Root map', '  Inside the Gate'])
  })

  it('never zooms closer than a sixth of the page, nor past its edges', async () => {
    const doc = cosmos()
    const gate = doc.maps[0]!.elements.find((e) => e.id === 'gate')!
    if (gate.kind === 'world') Object.assign(gate, { radius: 5, center: { x: -495, y: 0 } })
    const pdf = await atlas(doc)
    const annot = pdf.context.lookup(pdf.getPages()[2]!.node.Annots()!.get(0), PDFDict)
    const box = annot.lookup(PDFName.of('Dest'), PDFArray).asArray().slice(2).map((n) => Math.round((n as PDFNumber).asNumber()))
    expect(box).toEqual([0, 397, 198, 556])
  })

  it('refuses a plan with a map that was not rendered', async () => {
    const doc = cosmos()
    await expect(writeAtlas(doc, planAtlas(doc), rendered(doc).slice(0, 1), fonts())).rejects.toThrow('the map "Inside the Gate" was not rendered')
  })
})
