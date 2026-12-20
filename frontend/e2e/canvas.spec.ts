import { expect, test, type Page } from '@playwright/test'
import { createProjectWith, worldEl } from './fixtures.ts'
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

test('arrange: align, space evenly, and space round an orbit', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Arrange test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(
      worldEl('A', W, -200, 0),
      worldEl('B', W, 0, 37),
      worldEl('C', W, 150, -20),
      {
        kind: 'ornament', id: 'orbit', layerId: layer(0, 'Background'), minZoom: null, maxZoom: null, center: { x: 0, y: 0 }, radius: 300,
        startAngle: 0, endAngle: 360, stroke: { paint: { type: 'solid', color: '#a8752a' }, width: 3, dash: null, opacity: 1 },
        doubleGap: 0, glow: null, ticks: null, motif: { type: 'ring' }, spin: 0,
      },
    )
  })
  await page.goto(`/#/p/${id}`)
  const body = (world: string) => page.locator(`[data-id="${world}"] circle.body`)
  const center = async (world: string) => ({ x: Number(await body(world).getAttribute('cx')), y: Number(await body(world).getAttribute('cy')) })
  await body('A').click()
  await body('B').click({ modifiers: ['Shift'] })
  await body('C').click({ modifiers: ['Shift'] })
  const arrange = page.locator('.panel-section').filter({ has: page.getByRole('heading', { name: 'Arrange' }) })

  // middles to the middle of the three: top -50, bottom 67
  await arrange.getByRole('button', { name: 'Align middles down' }).click()
  for (const w of ['A', 'B', 'C']) await expect(body(w)).toHaveAttribute('cy', '8.5')
  // the same gap between them: 410 wide, 180 of worlds, gaps of 115
  await arrange.getByRole('button', { name: 'Space evenly across' }).click()
  await expect(body('B')).toHaveAttribute('cx', '-25')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(body('B')).toHaveAttribute('cx', '0')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(body('B')).toHaveAttribute('cx', '-25')

  // with the ornament selected too, the worlds go round its ring, a third of a turn apart, and it stays
  await page.keyboard.press('ControlOrMeta+a')
  await expect(arrange).toContainText('The selected ornament is the orbit')
  await arrange.getByRole('button', { name: 'Space evenly round the ornament' }).click()
  await expect(async () => {
    const angles: number[] = []
    for (const w of ['A', 'B', 'C']) {
      const c = await center(w)
      expect(Math.hypot(c.x, c.y)).toBeCloseTo(300, 3)
      angles.push((Math.atan2(c.x, -c.y) * 180) / Math.PI)
    }
    angles.sort((a, b) => a - b)
    expect(angles[1]! - angles[0]!).toBeCloseTo(120, 3)
    expect(angles[2]! - angles[1]!).toBeCloseTo(120, 3)
  }).toPass()
  await waitSaved(page)
  const saved = await (await request.get(`/api/projects/${id}`)).json()
  expect(saved.doc.maps[0].elements.find((e: { id: string }) => e.id === 'orbit').center).toEqual({ x: 0, y: 0 })
})

test('minimap: a click there moves the view, and hiding it is remembered', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Minimap test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(worldEl('West', W, -600, 0), worldEl('East', W, 600, 0))
  })
  await page.goto(`/#/p/${id}`)
  const minimap = page.getByRole('group', { name: 'Minimap' })
  await expect(minimap).toBeVisible()

  // click where East is on the minimap: East comes to the middle of the canvas
  const svg = minimap.locator('> svg')
  const [vx, vy, vw, vh] = (await svg.getAttribute('viewBox'))!.split(' ').map(Number) as [number, number, number, number]
  const box = (await svg.boundingBox())!
  await page.mouse.click(box.x + ((600 - vx) / vw) * box.width, box.y + ((0 - vy) / vh) * box.height)
  const canvas = (await page.getByTestId('canvas').boundingBox())!
  await expect(async () => {
    const east = (await page.locator('[data-id="East"] circle.body').boundingBox())!
    expect(Math.abs(east.x + east.width / 2 - (canvas.x + canvas.width / 2))).toBeLessThan(3)
    expect(Math.abs(east.y + east.height / 2 - (canvas.y + canvas.height / 2))).toBeLessThan(3)
  }).toPass()

  await page.getByRole('button', { name: 'Hide the minimap' }).click()
  await expect(minimap).toBeHidden()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Show the minimap' })).toBeVisible()
  await expect(minimap).toBeHidden()
  await page.getByRole('button', { name: 'Show the minimap' }).click()
  await expect(minimap).toBeVisible()
})
