import { expect, test, type Page } from '@playwright/test'
import { createProjectWith, linkEl, worldEl } from './fixtures.ts'
import { createProject, waitSaved } from './helpers.ts'

async function placeWorlds(page: Page, points: [number, number][]) {
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.getByRole('button', { name: 'World tool' }).click()
  for (const [x, y] of points) await page.mouse.click(box.x + x, box.y + y)
  return box
}

async function dragFromTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

test('draw, style, bend and cascade-delete a link', async ({ page }) => {
  await createProject(page, 'Links test')
  const box = await placeWorlds(page, [
    [300, 300],
    [600, 300],
  ])
  const a = { x: box.x + 300, y: box.y + 300 }
  const b = { x: box.x + 600, y: box.y + 300 }

  await page.getByRole('button', { name: 'Link tool' }).click()
  await dragFromTo(page, a, b)
  const link = page.locator('.el-link')
  await expect(link).toHaveCount(1)
  await expect(page.getByLabel('Link name')).toBeVisible()

  await page.getByLabel('Style').selectOption({ label: 'River' })
  await page.getByLabel('Travel time (days)').fill('3')

  // bend it: drag the midpoint knob down
  const mid = page.locator('[data-handle="mid"]').first()
  const midBox = (await mid.boundingBox())!
  const midCenter = { x: midBox.x + midBox.width / 2, y: midBox.y + midBox.height / 2 }
  await dragFromTo(page, midCenter, { x: midCenter.x, y: midCenter.y + 120 })
  await expect(page.locator('[data-handle="via"]')).toHaveCount(1)
  // the course is now a curve through the new node; the river drawn about it meanders, as rivers do
  await expect(page.locator('.selection-path').first()).toHaveAttribute('d', /C/)

  // the link follows a moved world
  await page.getByRole('button', { name: 'Select tool' }).click()
  const before = await link.locator('path.hit').getAttribute('d')
  await dragFromTo(page, b, { x: b.x, y: b.y - 100 })
  await expect(link.locator('path.hit')).not.toHaveAttribute('d', before!)

  await waitSaved(page)
  await page.reload()
  await expect(page.locator('.el-link')).toHaveCount(1)

  // deleting a world deletes its links (the camera refits after a reload, so click the circle itself)
  await page.locator('.el-world').first().locator('circle.body').first().click()
  await page.keyboard.press('Delete')
  await expect(page.locator('.el-link')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator('.el-link')).toHaveCount(1)
  await waitSaved(page)
})

test('a river meanders between its worlds, and a route follows its bends', async ({ page, request }) => {
  const id = await createProjectWith(request, 'River test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(
      worldEl('Spring', W, -300, 0),
      worldEl('Delta', W, 300, 0),
      linkEl('river', layer(0, 'Links'), ['root', 'Spring'], ['root', 'Delta'], { styleId: 'ls-river', costs: { 'm-days': 3 } }),
    )
  })
  await page.goto(`/#/p/${id}`)
  const line = page.locator('[data-id="river"] path.hit')
  const d = (await line.getAttribute('d'))!
  // drawn as a bent polyline, from rim to rim of its worlds (radius 30)
  const numbers = d.replace(/[ML]/g, ' ').trim().split(/\s+/).map(Number)
  const points = Array.from({ length: numbers.length / 2 }, (_, i) => ({ x: numbers[2 * i]!, y: numbers[2 * i + 1]! }))
  expect(points.length).toBeGreaterThan(100)
  expect(Math.hypot(points[0]!.x + 300, points[0]!.y)).toBeCloseTo(30, 1)
  expect(Math.hypot(points.at(-1)!.x - 300, points.at(-1)!.y)).toBeCloseTo(30, 1)
  expect(Math.max(...points.map((p) => Math.abs(p.y)))).toBeGreaterThan(10)

  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('tab', { name: 'Route' }).click()
  await page.getByLabel('From', { exact: true }).selectOption({ label: 'Spring' })
  await page.getByLabel('To', { exact: true }).selectOption({ label: 'Delta' })
  await expect(page.locator('.explore-overlay .route-leg path').first()).toHaveAttribute('d', d)
})
