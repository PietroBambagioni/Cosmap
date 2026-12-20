import { expect, test } from '@playwright/test'
import { createProject, waitSaved } from './helpers.ts'

test('draw a region with the pen, add a ring and text along a link, then reload', async ({ page }) => {
  await createProject(page, 'Decorations test')
  const box = (await page.getByTestId('canvas').boundingBox())!
  const at = (x: number, y: number) => page.mouse.click(box.x + x, box.y + y)

  // region: three clicks and a click back on the first node; the last node is dragged smooth
  await page.keyboard.press('r')
  await at(200, 200)
  await at(400, 180)
  await page.mouse.move(box.x + 420, box.y + 380)
  await page.mouse.down()
  await page.mouse.move(box.x + 470, box.y + 420, { steps: 3 })
  await page.mouse.up()
  await at(201, 201)
  const region = page.locator('.el-region')
  await expect(region).toHaveCount(1)
  await expect(page.getByLabel('Region name')).toBeVisible()
  await expect(region.locator('path').first()).toHaveAttribute('d', /C/)

  // the fingerprint texture draws contour lines clipped to the region
  await expect(region.locator('path[clip-path]')).toHaveCount(1)
  await page.getByLabel('Pattern').selectOption('stars')
  await expect(region.locator('pattern circle').first()).toBeAttached()
  // the sea fills its own frayed coast, as plain geometry: nothing for the browser to filter or mask per frame
  await page.getByLabel('Pattern').selectOption('sea')
  await expect(region.locator('path[fill-rule="evenodd"]')).toHaveCount(1)
  await expect(region.locator('mask, filter, [mask], [filter]')).toHaveCount(0)
  await page.getByLabel('Pattern').selectOption('waves')
  await expect(region.locator('pattern circle').first()).toBeAttached()
  await expect(region.locator('path[fill-rule="evenodd"]')).toHaveCount(0)

  // ornament: drag out the radius from the center
  await page.keyboard.press('o')
  await page.mouse.move(box.x + 700, box.y + 400)
  await page.mouse.down()
  await page.mouse.move(box.x + 800, box.y + 400, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('.el-ornament')).toHaveCount(1)
  const radius = await page.getByLabel('Radius').first().inputValue()
  expect(Number(radius)).toBeGreaterThan(50)
  await page.getByLabel('Ticks').check()
  await expect(page.locator('.el-ornament line').first()).toBeAttached()

  // two worlds and a link for the text to follow
  await page.getByRole('button', { name: 'World tool' }).click()
  await at(250, 600)
  await at(550, 600)
  await page.keyboard.press('l')
  await page.mouse.move(box.x + 250, box.y + 600)
  await page.mouse.down()
  await page.mouse.move(box.x + 550, box.y + 600, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('.el-link')).toHaveCount(1)

  await page.keyboard.press('t')
  await at(400, 520)
  const textField = page.getByLabel('Text', { exact: true })
  await expect(textField).toBeFocused()
  await textField.fill('River Styx')
  await page.getByLabel('Placement').selectOption('link')
  await expect(page.locator('.el-text textPath')).toHaveText('RIVER STYX')

  await waitSaved(page)
  await page.reload()
  await expect(page.locator('.el-region')).toHaveCount(1)
  await expect(page.locator('.el-ornament line')).not.toHaveCount(0)
  await expect(page.locator('.el-text textPath')).toHaveText('RIVER STYX')
})

test('an ornament turns into a sun, a radiant ring, a star, a moon, an asteroid belt and an orbit, each with its own fields, and stays so', async ({ page }) => {
  await createProject(page, 'Motifs test')
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.keyboard.press('o')
  await page.mouse.move(box.x + 500, box.y + 400)
  await page.mouse.down()
  await page.mouse.move(box.x + 600, box.y + 400, { steps: 4 })
  await page.mouse.up()
  const ornament = page.locator('.el-ornament')
  const type = page.getByRole('combobox', { name: 'Type', exact: true }).first()
  await expect(type).toHaveValue('ring')

  // the sun's disc and rays are one filled path; its rays are counted in its subpaths
  await type.selectOption('sun')
  const rays = page.getByLabel('Rays', { exact: true })
  await rays.fill('12')
  await rays.press('Enter')
  const sunPath = ornament.locator('path[fill]:not([fill="none"]):not([fill="transparent"])').last()
  await expect.poll(async () => ((await sunPath.getAttribute('d')) ?? '').split('Z').length - 1).toBe(13)
  await expect(page.getByLabel('From °')).toBeVisible()

  // a radiant ring keeps the sun's rays and drops its disc
  await type.selectOption('radiant')
  await expect(page.getByLabel('Rays', { exact: true })).toHaveValue('12')
  await expect.poll(async () => ((await sunPath.getAttribute('d')) ?? '').split('Z').length - 1).toBe(12)
  await expect(sunPath).not.toHaveAttribute('d', /A/)

  // star and moon are whole figures: no arc, no ticks, no arc handles
  await type.selectOption('star')
  await expect(page.getByLabel('Points')).toHaveValue('8')
  await expect(page.getByLabel('From °')).toHaveCount(0)
  await expect(page.getByLabel('Ticks')).toHaveCount(0)
  await expect(page.locator('[data-handle="ornament-start"]')).toHaveCount(0)
  await type.selectOption('moon')
  await expect(page.getByLabel('Phase')).toBeVisible()

  // an asteroid belt: rocks drawn straight in the ornament, a new scatter at each shuffle
  await type.selectOption('asteroids')
  const rocks = ornament.locator(':scope > path:not(.hit)')
  await expect(rocks).toHaveCount(60)
  const before = (await rocks.first().getAttribute('d'))!
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await expect(rocks.first()).not.toHaveAttribute('d', before)

  await type.selectOption('orbit')
  const beads = page.getByLabel('Beads')
  await beads.fill('5')
  await beads.press('Enter')
  // the glow draws them again, grown, in a group of its own
  const drawn = ornament.locator(':scope > circle')
  await expect(drawn).toHaveCount(5)

  await waitSaved(page)
  await page.reload()
  await expect(drawn).toHaveCount(5)
  // the ring's wide hit line lies over the beads: click where one is
  const bead = (await drawn.first().boundingBox())!
  await page.mouse.click(bead.x + bead.width / 2, bead.y + bead.height / 2)
  await expect(page.getByRole('combobox', { name: 'Type', exact: true }).first()).toHaveValue('orbit')
})
