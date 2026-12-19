import { expect, test } from '@playwright/test'
import { createGeneratedProject } from './fixtures.ts'

test('the demo cosmos renders, explores and routes across maps', async ({ page, request }) => {
  const id = await createGeneratedProject(request, 'demo')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-group')).toHaveCount(5)
  await expect(page.locator('.el-region')).toHaveCount(2)
  await expect(page.locator('.el-ornament')).toHaveCount(2)
  await expect(page.locator('.el-text textPath')).toHaveCount(2)
  // glows and wobbles are shapes, not filters: Safari runs those on the CPU, at a cost that grows with the zoom squared
  await expect(page.locator('feGaussianBlur')).toHaveCount(0)
  await expect(page.locator('.el-link filter')).toHaveCount(0)
  await expect(page.locator('.el-group .halo .glow')).toHaveCount(5)
  await expect(page.locator('.el-ornament .glow')).toHaveCount(1)
  await expect(page.locator('.el-link .glow').first()).toBeAttached()
  // fitted to the whole cosmos, the small worlds are below their zoom range
  const shown = await page.locator('.el-world').count()
  expect(shown).toBeGreaterThan(20)
  expect(shown).toBeLessThan(50)

  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('tab', { name: 'Route' }).click()
  const to = page.getByLabel('To', { exact: true })
  const from = page.getByLabel('From', { exact: true })
  // into the Deep's submap: its way in needs the Rite of Ash
  const fromValue = await from.locator('option', { hasText: 'The Woven Cosmos' }).first().getAttribute('value')
  await from.selectOption(fromValue!)
  const deep = await to.locator('option', { hasText: 'Under the Deep' }).first().getAttribute('value')
  await to.selectOption(deep!)
  const result = page.getByRole('region', { name: 'Route' })
  await expect(result).toContainText('No route')
  await page.getByLabel('Rite of Ash').check()
  await expect(result.getByRole('button', { name: 'Under the Deep' })).toBeVisible()
  expect(errors).toEqual([])
})
