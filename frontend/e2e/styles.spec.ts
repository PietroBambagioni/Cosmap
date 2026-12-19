import { expect, test, type Page } from '@playwright/test'
import { createProject, waitSaved } from './helpers.ts'

/** The first gradient stop color of each world, in document order. */
async function worldColors(page: Page): Promise<string[]> {
  return page.locator('.el-world').evaluateAll((worlds) =>
    worlds.map((w) => w.querySelector('radialGradient stop, linearGradient stop')?.getAttribute('stop-color') ?? 'none'),
  )
}

test('group worlds, style the group, override one world, restyle the style', async ({ page }) => {
  await createProject(page, 'Styles test')
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.getByRole('button', { name: 'World tool' }).click()
  for (const x of [300, 420, 540]) await page.mouse.click(box.x + x, box.y + 350)
  await page.keyboard.press('Escape')

  await page.mouse.move(box.x + 200, box.y + 250)
  await page.mouse.down()
  await page.mouse.move(box.x + 650, box.y + 450, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press('ControlOrMeta+g')
  await expect(page.getByLabel('Group name')).toBeVisible()
  await expect(page.locator('.el-group .halo circle.hit')).toHaveCount(3)

  await page.getByLabel('Style of its worlds').selectOption({ label: 'Infernal' })
  await expect.poll(() => worldColors(page)).toEqual(['#c4453f', '#c4453f', '#c4453f'])

  // one world picks its own style
  await page.mouse.click(box.x + 540, box.y + 350)
  await page.getByLabel('World style').selectOption({ label: 'Pale' })
  await expect.poll(() => worldColors(page)).toEqual(['#c4453f', '#c4453f', '#f1efe8'])

  // editing the group's style recolors the members that use it
  await page.getByRole('tab', { name: 'Styles' }).click()
  await page.getByRole('button', { name: 'Edit Infernal' }).click()
  await page.getByLabel('Stop 1', { exact: true }).fill('#00ff00')
  await expect.poll(() => worldColors(page)).toEqual(['#00ff00', '#00ff00', '#f1efe8'])

  // moving the group moves its worlds
  await page.getByRole('tab', { name: 'Inspector' }).click()
  const halo = page.locator('.el-group .halo circle.hit').first()
  const haloBox = (await halo.boundingBox())!
  const cxBefore = await page.locator('.el-world').first().locator('circle.body').first().getAttribute('cx')
  await page.mouse.move(haloBox.x + 4, haloBox.y + haloBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(haloBox.x + 54, haloBox.y + haloBox.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('.el-world').first().locator('circle.body').first()).not.toHaveAttribute('cx', cxBefore!)
  await waitSaved(page)
})

test('a stop added to a gradient lands between the others, and its color and offset show', async ({ page }) => {
  await createProject(page, 'Stops test')
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.getByRole('button', { name: 'World tool' }).click()
  await page.mouse.click(box.x + 400, box.y + 350)
  await page.keyboard.press('Escape')
  const stops = () =>
    page
      .locator('.el-world radialGradient[id*="fill-"] stop')
      .evaluateAll((els) => els.map((s) => [s.getAttribute('offset'), s.getAttribute('stop-color')]))

  // the world has no style, so it uses Core, the first
  await page.getByRole('tab', { name: 'Styles' }).click()
  await page.getByRole('button', { name: 'Edit Core' }).click()
  await page.getByRole('button', { name: 'Add stop' }).click()
  await page.getByLabel('Stop 2', { exact: true }).fill('#00ff00')
  await expect.poll(stops).toEqual([
    ['0', '#7f9fb8'],
    ['0.5', '#00ff00'],
    ['1', '#36506a'],
  ])

  // an offset below an earlier stop's moves the stop there, rather than leaving it stuck at that offset
  await page.getByRole('spinbutton', { name: 'At', exact: true }).nth(2).fill('0.2')
  await expect.poll(stops).toEqual([
    ['0', '#7f9fb8'],
    ['0.2', '#36506a'],
    ['0.5', '#00ff00'],
  ])
  await waitSaved(page)
})

test('an element with no style uses the first style of its kind: the menus list only named styles', async ({ page }) => {
  await createProject(page, 'Menus test')
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.getByRole('button', { name: 'World tool' }).click()
  for (const x of [300, 600]) await page.mouse.click(box.x + x, box.y + 300)
  await page.getByRole('button', { name: 'Link tool' }).click()
  await page.mouse.move(box.x + 300, box.y + 300)
  await page.mouse.down()
  await page.mouse.move(box.x + 600, box.y + 300, { steps: 8 })
  await page.mouse.up()

  const linkStyle = page.getByRole('combobox', { name: 'Style', exact: true })
  await expect(linkStyle.locator('option')).toHaveText(['Path', 'River', 'Root'])
  await expect(linkStyle).toHaveValue('ls-path')

  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.mouse.click(box.x + 300, box.y + 300)
  const worldStyle = page.getByRole('combobox', { name: 'World style' })
  await expect(worldStyle.locator('option')).toHaveText(['Core', 'Verdant', 'Gilded', 'Infernal', 'Pale', 'Umbral'])
  await expect(worldStyle).toHaveValue('ws-core')
  const textStyle = page.getByRole('combobox', { name: 'Text style' })
  await expect(textStyle.locator('option')).toHaveText(['Name', 'Title', 'Label'])
  await expect(textStyle).toHaveValue('ts-name')

  // editing the default style restyles the link that names none
  await page.getByRole('tab', { name: 'Styles' }).click()
  await page.getByRole('tab', { name: 'Links', exact: true }).click()
  await expect(page.getByTestId('style-Path')).toContainText('default')
  await page.getByRole('button', { name: 'Edit Path' }).click()
  await page.getByRole('button', { name: 'Override Opacity' }).click()
  await page.getByRole('spinbutton', { name: 'Opacity', exact: true }).fill('0.5')
  await expect(page.locator('.el-link')).toHaveAttribute('opacity', '0.5')
  await waitSaved(page)
})
