import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { createProject, waitSaved } from './helpers.ts'

const ART = join(process.cwd(), '..', 'art')

/** Pick the image tool, click the canvas at (x, y) and choose `file` in the picker that opens. */
async function placeImage(page: Page, x: number, y: number, file: string): Promise<void> {
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.keyboard.press('i')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(box.x + x, box.y + y)])
  await chooser.setFiles(file)
}

/** How many distinct colors the map's PNG export has, sampled in the browser. */
async function exportColors(page: Page): Promise<number> {
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PNG' }).click()])
  const bytes = await readFile((await download.path())!)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  return page.evaluate(async (b64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${b64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = Math.round((300 * image.height) / image.width)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const colors = new Set<number>()
    for (let i = 0; i < data.length; i += 4) colors.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!)
    return colors.size
  }, bytes.toString('base64'))
}

test('place an SVG on the map, size and turn it; it survives a reload', async ({ page }) => {
  await createProject(page, 'Images')
  await placeImage(page, 500, 400, join(ART, 'ornaments', 'flame-crest.svg'))
  const image = page.locator('.el-image image')
  await expect(image).toHaveCount(1)
  expect(await image.getAttribute('href')).toMatch(/^data:image\/svg\+xml;base64,/)
  // the file is 600 by 144
  const inspector = page.locator('.inspector')
  const width = inspector.getByLabel('Width')
  await width.fill('600')
  await width.press('Enter')
  await expect(image).toHaveAttribute('width', '600')
  await expect(image).toHaveAttribute('height', '144')
  const rotation = inspector.getByLabel('Rotation (°)')
  await rotation.fill('30')
  await rotation.press('Enter')
  await expect(image).toHaveAttribute('transform', /^rotate\(30 /)

  await waitSaved(page)
  await page.reload()
  await expect(image).toHaveAttribute('width', '600')
  await expect(image).toHaveAttribute('transform', /^rotate\(30 /)
})

test('a file that is not an SVG is turned away, saying why', async ({ page }) => {
  await createProject(page, 'Not an image')
  const message = new Promise<string>((resolve) => page.once('dialog', (d) => void d.accept().then(() => resolve(d.message()))))
  await placeImage(page, 500, 400, join(process.cwd(), 'package.json'))
  expect(await message).toBe('package.json is not an SVG file.')
  await expect(page.locator('.el-image')).toHaveCount(0)
})

test('the PNG export draws the image', async ({ page }) => {
  await createProject(page, 'Image export')
  await placeImage(page, 500, 400, join(ART, 'emblems', 'world-tree.svg'))
  await expect(page.locator('.el-image')).toHaveCount(1)
  const withImage = await exportColors(page)
  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.locator('.el-image').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('.el-image')).toHaveCount(0)
  // the world tree's gradients and line work add colors the empty map does not have
  expect(withImage).toBeGreaterThan((await exportColors(page)) + 50)
})

test('the viewer draws the image, loaded', async ({ page }, info) => {
  await createProject(page, 'Image viewer')
  await placeImage(page, 500, 400, join(ART, 'ornaments', 'medallion-fire.svg'))
  await expect(page.locator('.el-image')).toHaveCount(1)
  await waitSaved(page)
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download viewer' }).click()])
  const file = info.outputPath('viewer.html')
  await download.saveAs(file)

  await page.goto(`file://${file}`)
  const image = page.locator('.el-image image')
  await expect(image).toHaveCount(1)
  // the browser decoded the SVG: an image that failed to load has no size to report
  const decoded = await image.evaluate(async (el) => {
    const probe = new Image()
    probe.src = el.getAttribute('href')!
    await probe.decode()
    return probe.naturalWidth > 0
  })
  expect(decoded).toBe(true)
})
