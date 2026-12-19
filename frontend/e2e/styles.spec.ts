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
