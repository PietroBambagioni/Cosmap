import { expect, test, type Page } from '@playwright/test'
import { createProject, waitSaved } from './helpers.ts'

const worlds = (page: Page) => page.locator('.el-world > circle.body')

async function canvasBox(page: Page) {
  const box = await page.getByTestId('canvas').boundingBox()
  if (!box) throw new Error('canvas not visible')
  return box
}

test('place, move, undo and persist worlds', async ({ page }) => {
  await createProject(page, 'Canvas test')
  const box = await canvasBox(page)
  await page.getByRole('button', { name: 'World tool' }).click()
  for (const [dx, dy] of [
    [-200, 0],
    [0, 0],
    [200, 0],
  ] as const) {
    await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy)
  }
  await expect(worlds(page)).toHaveCount(3)

  // drag the middle world 100px to the right with the select tool
  await page.getByRole('button', { name: 'Select tool' }).click()
  const middle = worlds(page).nth(1)
  const before = Number(await middle.getAttribute('cx'))
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 50, cy, { steps: 5 })
  await page.mouse.move(cx + 100, cy, { steps: 5 })
  await page.mouse.up()
  await expect(middle).toHaveAttribute('cx', String(before + 100))

  // the whole drag is one undo step
  await page.keyboard.press('ControlOrMeta+z')
  await expect(middle).toHaveAttribute('cx', String(before))
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(middle).toHaveAttribute('cx', String(before + 100))

  await waitSaved(page)
  await page.reload()
  await expect(worlds(page)).toHaveCount(3)
  await expect(worlds(page).nth(1)).toHaveAttribute('cx', String(before + 100))
})

test('marquee select, delete and rename through the inspector', async ({ page }) => {
  await createProject(page, 'Inspector test')
  const box = await canvasBox(page)
  await page.getByRole('button', { name: 'World tool' }).click()
  await page.mouse.click(box.x + 300, box.y + 300)
  await page.mouse.click(box.x + 400, box.y + 300)
  await page.keyboard.press('Escape')

  // marquee around both worlds
  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 500, box.y + 400, { steps: 5 })
  await page.mouse.up()
  // only worlds: they are edited together
  await expect(page.getByRole('heading', { name: '2 worlds' })).toBeVisible()

  // click one world, rename it
  await page.mouse.click(box.x + 300, box.y + 300)
  await page.getByLabel('World name').fill('Midrealm')
  await expect(page.locator('.el-world text').filter({ hasText: 'MIDREALM' })).toBeVisible()

  await page.mouse.click(box.x + 400, box.y + 300)
  await page.keyboard.press('Delete')
  await expect(worlds(page)).toHaveCount(1)
  await waitSaved(page)
})

test('hidden and locked layers', async ({ page }) => {
  await createProject(page, 'Layers test')
  const box = await canvasBox(page)
  await page.getByRole('button', { name: 'World tool' }).click()
  await page.mouse.click(box.x + 300, box.y + 300)
  await page.getByRole('tab', { name: 'Layers' }).click()
  await page.getByRole('button', { name: 'Hide Worlds' }).click()
  await expect(worlds(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Show Worlds' }).click()
  await page.getByRole('button', { name: 'Lock Worlds' }).click()
  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.mouse.click(box.x + 300, box.y + 300)
  await page.getByRole('tab', { name: 'Inspector' }).click()
  await expect(page.getByLabel('World name')).toHaveCount(0)
})

test('right click puts the tool down and finishes a path in progress', async ({ page }) => {
  await createProject(page, 'Right click test')
  const box = await canvasBox(page)
  const at = (x: number, y: number) => page.mouse.click(box.x + x, box.y + y)
  const selectTool = page.getByRole('button', { name: 'Select tool' })

  await page.keyboard.press('w')
  await at(300, 300)
  await expect(worlds(page)).toHaveCount(1)
  await at(500, 300)
  await expect(worlds(page)).toHaveCount(2)
  await page.mouse.click(box.x + 400, box.y + 500, { button: 'right' })
  await expect(selectTool).toHaveAttribute('aria-pressed', 'true')
  await at(400, 500)
  await expect(worlds(page)).toHaveCount(2)

  // a region in progress is kept, not thrown away
  await page.keyboard.press('r')
  await at(200, 450)
  await at(350, 420)
  await at(300, 600)
  await page.mouse.click(box.x + 600, box.y + 600, { button: 'right' })
  await expect(page.locator('.el-region')).toHaveCount(1)
  await expect(selectTool).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Meta+z')
  await expect(page.locator('.el-region')).toHaveCount(0)
})
