import { expect, test } from '@playwright/test'
import { createProject, waitSaved } from './helpers.ts'

test('a renamed project survives a reload', async ({ page }) => {
  await createProject(page, 'Cosmos')
  await page.getByLabel('Project name', { exact: true }).fill('Cosmos of the Nine')
  await expect(page.getByTestId('save-status')).not.toHaveText('Saved')
  await waitSaved(page)
  await page.reload()
  await expect(page.getByLabel('Project name', { exact: true })).toHaveValue('Cosmos of the Nine')

  await page.getByLabel('Back to projects').click()
  await expect(page.getByRole('link', { name: 'Cosmos of the Nine' })).toBeVisible()
})

test('a project can be deleted', async ({ page }) => {
  await createProject(page, 'Doomed')
  await page.getByLabel('Back to projects').click()
  const row = page.getByRole('listitem').filter({ hasText: 'Doomed' })
  await row.getByRole('button', { name: 'Delete' }).click()
  await row.getByRole('button', { name: 'Delete for good' }).click()
  await expect(page.getByRole('link', { name: 'Doomed' })).toHaveCount(0)
})
