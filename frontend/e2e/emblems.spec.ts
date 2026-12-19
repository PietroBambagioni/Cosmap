import { expect, test } from '@playwright/test'
import { createProject, waitSaved } from './helpers.ts'

test('build an emblem from an icon, a shape and a drawn path; it survives a reload', async ({ page }) => {
  await createProject(page, 'Emblem test')
  const box = (await page.getByTestId('canvas').boundingBox())!
  await page.getByRole('button', { name: 'World tool' }).click()
  await page.mouse.click(box.x + 400, box.y + 350)
  await page.getByRole('button', { name: 'Add emblem' }).click()
  const dialog = page.getByRole('dialog', { name: 'Emblem editor' })
  await expect(dialog).toBeVisible()

  // an icon from the lazily loaded set
  await dialog.getByRole('button', { name: 'Add icon' }).click()
  await dialog.getByLabel('Search icons').fill('oak')
  await dialog.getByRole('button', { name: 'oak', exact: true }).click()
  const canvas = dialog.getByTestId('emblem-canvas')
  await expect(canvas.locator('[data-part]')).toHaveCount(1)

  // drag the icon to the right
  const c = (await canvas.boundingBox())!
  const center = { x: c.x + c.width / 2, y: c.y + c.height / 2 }
  const icon = canvas.locator('[data-part]').first()
  const before = await icon.getAttribute('transform')
  await page.mouse.move(center.x, center.y)
  await page.mouse.down()
  await page.mouse.move(center.x + 40, center.y, { steps: 4 })
  await page.mouse.up()
  await expect(icon).not.toHaveAttribute('transform', before!)

  // a ring with its own color
  await dialog.getByLabel('Add shape').selectOption('ring')
  // a select's accessible name includes its chosen option ("Fill World accent"), hence no exact match
  await dialog.getByRole('combobox', { name: 'Fill' }).selectOption('color')
  await dialog.getByLabel('Fill color', { exact: true }).fill('#ff0000')
  await expect(canvas.locator('[data-part][fill="#ff0000"]')).toHaveCount(1)

  // a closed drawn triangle
  await dialog.getByRole('button', { name: 'Draw' }).click()
  await page.mouse.click(center.x - 60, center.y + 80)
  await page.mouse.click(center.x + 60, center.y + 80)
  await page.mouse.click(center.x, center.y + 140)
  await page.mouse.click(center.x - 60, center.y + 80)
  await expect(canvas.locator('[data-part]')).toHaveCount(3)

  // Delete and undo inside the dialog act on the emblem, not on the selected world behind it
  await dialog.getByRole('button', { name: 'ring', exact: true }).click()
  await page.keyboard.press('Delete')
  await expect(canvas.locator('[data-part]')).toHaveCount(2)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(canvas.locator('[data-part]')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.el-world')).toHaveCount(1)

  const emblem = page.locator('.el-world .emblem')
  await expect(emblem.locator('path')).toHaveCount(3)
  const rendered = await emblem.innerHTML()
  await waitSaved(page)
  await page.reload()
  await expect(page.locator('.el-world .emblem path')).toHaveCount(3)
  expect(await page.locator('.el-world .emblem').innerHTML()).toBe(rendered)
})

test('the credits page names the icon license', async ({ page }) => {
  await page.goto('/#/credits')
  await expect(page.getByText('CC BY 3.0')).toBeVisible()
})
