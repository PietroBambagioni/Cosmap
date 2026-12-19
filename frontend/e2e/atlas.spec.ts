import { readFile } from 'node:fs/promises'
import { expect, test, type Download, type Page } from '@playwright/test'
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib'
import { createGeneratedProject, createProjectWith, linkEl, worldEl } from './fixtures.ts'

/** A root map with a gate into an inner realm, and a portal from the root down to the realm's forge. */
async function realm(request: Parameters<typeof createProjectWith>[0]) {
  return createProjectWith(request, 'Atlas Test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(
      worldEl('Gate', W, -200, 0, { styleId: 'ws-gilded', submapId: 'inner', lore: '# The Gate\n\nIt *burns*.' }),
      worldEl('Plain', W, 200, 0, { styleId: 'ws-verdant' }),
      linkEl('portal', layer(0, 'Links'), ['root', 'Plain'], ['inner', 'Forge'], { styleId: 'ls-river' }),
    )
    doc.maps.push({
      id: 'inner',
      name: 'Inner Realm',
      parent: { mapId: 'root', elementId: 'Gate', frame: { center: { x: 0, y: 0 }, radius: 200 } },
      background: { type: 'solid', color: '#14201f' },
      layers: [{ id: 'inner-worlds', name: 'Worlds', visible: true, locked: false, minZoom: null, maxZoom: null }],
      elements: [worldEl('Forge', 'inner-worlds', 0, 0, { styleId: 'ws-umbral', lore: 'Hot.' })],
    })
  })
}

async function downloadPdf(page: Page, resolution: string): Promise<Download> {
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  await dialog.getByLabel('Resolution').selectOption(resolution)
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PDF' }).click()])
  return download
}

/** The map image of a page: its size and its JPEG bytes. */
function pageImage(pdf: PDFDocument, index: number): { width: number; height: number; jpeg: Buffer } {
  const xobjects = pdf.getPages()[index]!.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
  const stream = pdf.context.lookup(xobjects.values()[0] as PDFRef)
  if (!(stream instanceof PDFRawStream)) throw new Error(`page ${index + 1} has no image`)
  const size = (key: string) => stream.dict.lookup(PDFName.of(key), PDFNumber).asNumber()
  return { width: size('Width'), height: size('Height'), jpeg: Buffer.from(stream.contents) }
}

/** Where the links of a page lead, as page indices, with what each says. */
function links(pdf: PDFDocument, index: number): [string, number][] {
  const pages = pdf.getPages()
  return (pages[index]!.node.Annots()?.asArray() ?? []).map((ref) => {
    const annot = pdf.context.lookup(ref, PDFDict)
    const dest = annot.lookup(PDFName.of('Dest'), PDFArray)
    return [annot.lookup(PDFName.of('Contents'), PDFHexString).decodeText(), pages.findIndex((p) => p.ref === dest.get(0))]
  })
}

/** How many distinct colors an image has, sampled in the browser. */
async function distinctColors(page: Page, jpeg: Buffer): Promise<number> {
  return page.evaluate(async (b64) => {
    const image = new Image()
    image.src = `data:image/jpeg;base64,${b64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = Math.round((200 * image.height) / image.width)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const colors = new Set<number>()
    for (let i = 0; i < data.length; i += 4) colors.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!)
    return colors.size
  }, jpeg.toString('base64'))
}

test('the PDF atlas has a page per map, drawn, with links between maps and into the lore', async ({ page, request }) => {
  const id = await realm(request)
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world')).toHaveCount(2)
  const download = await downloadPdf(page, '2048')
  expect(download.suggestedFilename()).toBe('atlas-test.pdf')
  const pdf = await PDFDocument.load(await readFile((await download.path())!))

  expect(pdf.getTitle()).toBe('Atlas Test')
  expect(pdf.getPageCount()).toBe(3)
  for (const index of [0, 1]) {
    const image = pageImage(pdf, index)
    expect(Math.max(image.width, image.height)).toBe(2048)
    expect(await distinctColors(page, image.jpeg)).toBeGreaterThan(50)
  }
  expect(links(pdf, 0)).toEqual([
    ['Gate', 2],
    ['Lore', 2],
    ['Enter Inner Realm', 1],
  ])
  expect(links(pdf, 1)).toEqual([
    ['Forge', 2],
    ['Go to Plain', 0],
    ['Back to Atlas Test', 0],
    ['Lore', 2],
  ])
})

test('the demo project exports as an atlas', async ({ page, request }) => {
  const id = await createGeneratedProject(request, 'demo')
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world').first()).toBeVisible()
  const download = await downloadPdf(page, '2048')
  const pdf = await PDFDocument.load(await readFile((await download.path())!))
  const maps = (await (await request.get(`/api/projects/${id}`)).json()).doc.maps.length
  expect(pdf.getPageCount()).toBeGreaterThan(maps)
  for (let index = 0; index < maps; index++) expect(await distinctColors(page, pageImage(pdf, index).jpeg)).toBeGreaterThan(50)
})
