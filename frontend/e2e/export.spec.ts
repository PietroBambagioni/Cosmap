import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { createProjectWith, linkEl, worldEl } from './fixtures.ts'

async function smallCosmos(request: Parameters<typeof createProjectWith>[0], name: string) {
  return createProjectWith(request, name, (doc, layer) => {
    const W = layer(0, 'Worlds')
    const L = layer(0, 'Links')
    doc.maps[0].elements.push(
      worldEl('Asgard', W, -200, 0, { styleId: 'ws-gilded', lore: '# Golden Hall\n\nWhere the gods feast.' }),
      worldEl('Midgard', W, 0, 120, { styleId: 'ws-verdant' }),
      worldEl('Hel', W, 200, 0, { styleId: 'ws-umbral' }),
      linkEl('am', L, ['root', 'Asgard'], ['root', 'Midgard'], { styleId: 'ls-river', costs: { 'm-days': 2 } }),
      linkEl('mh', L, ['root', 'Midgard'], ['root', 'Hel'], { styleId: 'ls-path', costs: { 'm-days': 5 } }),
    )
  })
}

/** Width and height from a PNG's IHDR chunk. */
function pngHeader(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

/** How many distinct colors a PNG has, sampled in the browser. */
async function distinctColors(page: Page, bytes: Buffer): Promise<number> {
  return page.evaluate(async (b64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${b64}`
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
  }, bytes.toString('base64'))
}

test('PNG export has the size it announces and is not blank', async ({ page, request }) => {
  const id = await smallCosmos(request, 'Png test')
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world')).toHaveCount(3)
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  await dialog.getByLabel('Scale').selectOption('2')
  const announced = (await dialog.getByTestId('png-size').textContent())!.match(/(\d+) × (\d+)/)!
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PNG' }).click()])
  expect(download.suggestedFilename()).toBe('png-test-png-test.png')
  const bytes = await readFile((await download.path())!)
  expect(pngHeader(bytes)).toEqual({ width: Number(announced[1]), height: Number(announced[2]) })
  expect(await distinctColors(page, bytes)).toBeGreaterThan(50)
})

test('the viewer opens from file://, shows lore and finds routes, with the latest edits', async ({ page, request }, info) => {
  const id = await smallCosmos(request, 'Viewer test')
  await page.goto(`/#/p/${id}`)
  // an edit right before exporting must be in the file
  await page.getByLabel('Project name', { exact: true }).fill('Nine Realms')
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download viewer' }).click()])
  expect(download.suggestedFilename()).toBe('nine-realms.html')
  const file = info.outputPath('viewer.html')
  await download.saveAs(file)

  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`file://${file}`)
  await expect(page.getByRole('heading', { name: 'Nine Realms' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'World tool' })).toHaveCount(0)
  await page.locator('[data-id="Asgard"] circle.body').click()
  await expect(page.getByRole('article', { name: 'Lore' }).getByRole('heading', { name: 'Golden Hall' })).toBeVisible()

  await page.getByRole('tab', { name: 'Route' }).click()
  await page.getByLabel('From', { exact: true }).selectOption({ label: 'Asgard' })
  await page.getByLabel('To', { exact: true }).selectOption({ label: 'Hel' })
  const result = page.getByRole('region', { name: 'Route' })
  await expect(result.locator('li')).toHaveText(['Asgard', 'Midgard', 'Hel'])
  await expect(result.locator('.totals')).toHaveText('7 days')
  await page.getByRole('button', { name: 'Credits' }).click()
  await expect(page.getByRole('dialog', { name: 'Credits' })).toContainText('CC BY 3.0')
  expect(errors).toEqual([])
})

test('after an export the dialog keeps the keys: Escape closes it, and no key reaches the map', async ({ page, request }) => {
  const id = await smallCosmos(request, 'Keys test')
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world')).toHaveCount(3)
  await page.locator('[data-id="Asgard"] circle.body').click()
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const download = dialog.getByRole('button', { name: 'Download PNG' })
  await Promise.all([page.waitForEvent('download'), download.click()])
  await expect(download).toBeEnabled()
  // Delete would remove the selected world if the key got past the dialog
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.el-world')).toHaveCount(3)
})
