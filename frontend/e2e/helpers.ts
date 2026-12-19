import { expect, type Page } from '@playwright/test'

export async function createProject(page: Page, name: string): Promise<void> {
  await page.goto('/')
  await page.getByLabel('New project name').fill(name)
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\#\/p\//)
  await expect(page.getByLabel('Project name', { exact: true })).toHaveValue(name)
}

export async function waitSaved(page: Page): Promise<void> {
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
}
