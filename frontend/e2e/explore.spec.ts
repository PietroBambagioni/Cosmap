import { expect, test } from '@playwright/test'
import { createProjectWith, linkEl, worldEl } from './fixtures.ts'

test('explore: lore cards, routes across maps, requirements, submaps and semantic zoom', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Explore test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    const L = layer(0, 'Links')
    doc.requirements = [{ id: 'key', name: 'Silver Key' }]
    doc.maps[0].elements.push(
      worldEl('Asgard', W, -300, 0, { lore: '# The Hall\n\nGods *feast* here. <b>raw</b>' }),
      worldEl('Bifrost', W, 0, -150, { submapId: 'inner' }),
      worldEl('Carcosa', W, 0, 150),
      worldEl('Dis', W, 300, 0),
      worldEl('Tiny', W, 300, 250, { minZoom: 8 }),
      linkEl('ab', L, ['root', 'Asgard'], ['root', 'Bifrost'], { costs: { 'm-days': 2 } }),
      linkEl('ac', L, ['root', 'Asgard'], ['root', 'Carcosa'], { costs: { 'm-days': 3 } }),
      linkEl('cd', L, ['root', 'Carcosa'], ['root', 'Dis'], { costs: { 'm-days': 3 } }),
      linkEl('ad', L, ['root', 'Asgard'], ['root', 'Dis'], { costs: { 'm-days': 1 }, requires: ['key'] }),
      linkEl('down', L, ['root', 'Bifrost'], ['inner', 'Gate']),
    )
    doc.maps.push({
      id: 'inner', name: 'Inner Realm', parent: { mapId: 'root', elementId: 'Bifrost', frame: { center: { x: 0, y: 0 }, radius: 200 } },
      background: { type: 'solid', color: '#14201f' },
      layers: [{ id: 'inner-worlds', name: 'Worlds', visible: true, locked: false, minZoom: null, maxZoom: null }],
      elements: [
        worldEl('Gate', 'inner-worlds', -100, 0),
        worldEl('Throne', 'inner-worlds', 100, 0),
        linkEl('in', 'inner-worlds', ['inner', 'Gate'], ['inner', 'Throne'], { costs: { 'm-days': 4 } }),
      ],
    })
  })
  await page.goto(`/#/p/${id}`)
  await page.getByRole('button', { name: 'Explore' }).click()
  await expect(page.getByRole('button', { name: 'World tool' })).toBeHidden()

  // semantic zoom hides Tiny at this zoom
  await expect(page.locator('.el-world')).toHaveCount(4)

  // lore: markdown rendered, raw HTML dropped
  await page.locator('[data-id="Asgard"] circle.body').click()
  const lore = page.getByRole('article', { name: 'Lore' })
  await expect(lore.getByRole('heading', { name: 'The Hall' })).toBeVisible()
  await expect(lore.locator('em')).toHaveText('feast')
  await expect(lore.locator('b')).toHaveCount(0)

  // a route that leaves the root map through Bifrost
  await page.getByRole('tab', { name: 'Route' }).click()
  await page.getByLabel('From', { exact: true }).selectOption({ label: 'Asgard (Explore test)' })
  await page.getByLabel('To', { exact: true }).selectOption({ label: 'Throne (Inner Realm)' })
  const result = page.getByRole('region', { name: 'Route' })
  await expect(result.locator('li')).toHaveText(['Asgard', 'Bifrost', 'Gate', 'Throne'])
  await expect(result.locator('.totals')).toHaveText('7 days') // 2 + default 1 + 4
  await expect(page.locator('.explore-overlay .route-leg')).toHaveCount(1)

  // pick the end on the map; the keyed shortcut opens only with the key
  await page.getByRole('button', { name: 'Pick on map' }).nth(1).click()
  await page.locator('[data-id="Dis"] circle.body').click()
  await expect(result.locator('li')).toHaveText(['Asgard', 'Carcosa', 'Dis'])
  await page.getByLabel('Silver Key').check()
  await expect(result.locator('li')).toHaveText(['Asgard', 'Dis'])

  // into the submap through its badge, and back through the exit
  await page.locator('[data-enter="inner"]').click()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toContainText('Inner Realm')
  await expect(page.locator('[data-id="Throne"]')).toHaveCount(1)
  // through the door the way in arrives by
  await page.locator('.door[data-exit-world="Bifrost"]').click()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toBeHidden()
  await expect(page.locator('[data-id="Asgard"]')).toHaveCount(1)
})

test('project panel: metrics and requirements', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Metrics test', () => {})
  await page.goto(`/#/p/${id}`)
  await page.getByRole('tab', { name: 'Project' }).click()
  await page.getByRole('button', { name: 'Add metric' }).click()
  const metric = page.getByTestId('metric-1')
  await metric.getByLabel('Metric name').fill('Danger')
  await metric.getByLabel('Metric unit').fill('pts')
  await page.getByRole('button', { name: 'Add requirement' }).click()
  await page.getByLabel('Requirement name').fill('Rite of Ash')
  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('tab', { name: 'Route' }).click()
  await expect(page.getByLabel('Weight of Danger')).toBeVisible()
  await expect(page.getByLabel('Rite of Ash')).toBeVisible()
})
