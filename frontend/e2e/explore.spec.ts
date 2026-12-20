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
  await page.getByRole('button', { name: 'Pick the end on the map' }).click()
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

test('search: ⌘K finds what is named on any map, selects it when editing, opens its lore when exploring', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Search test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    const hidden = layer(0, 'Labels')
    doc.maps[0].layers.find((l: { id: string }) => l.id === hidden).visible = false
    doc.maps[0].elements.push(
      worldEl('Asgard', W, -300, 0, { lore: '# The Hall' }),
      worldEl('Bifrost', W, 0, -150, { submapId: 'inner' }),
      worldEl('Tiny', W, 300, 250, { minZoom: 8 }),
      worldEl('Veiled', hidden, 300, -250),
    )
    doc.maps.push({
      id: 'inner', name: 'Inner Realm', parent: { mapId: 'root', elementId: 'Bifrost', frame: { center: { x: 0, y: 0 }, radius: 200 } },
      background: { type: 'solid', color: '#14201f' },
      layers: [{ id: 'inner-worlds', name: 'Worlds', visible: true, locked: false, minZoom: null, maxZoom: null }],
      elements: [worldEl('Throne', 'inner-worlds', 100, 0)],
    })
  })
  await page.goto(`/#/p/${id}`)
  const dialog = page.getByRole('dialog', { name: 'Search' })
  const input = dialog.getByRole('combobox', { name: 'Search the project' })
  const options = dialog.getByRole('option')

  // a world inside a submap: its map opens and it is selected
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+KeyK')
  await input.fill('thr')
  await expect(options).toHaveCount(1)
  await expect(options.first()).toContainText('Throne')
  await expect(options.first()).toContainText('Search test › Inner Realm')
  await input.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toContainText('Inner Realm')
  await expect(page.getByLabel('World name')).toHaveValue('Throne')

  // the editor finds what is on a hidden layer; arrows move through the results
  await page.keyboard.press('ControlOrMeta+KeyK')
  await input.fill('i')
  // a map whose name starts so first, then the rest by name
  await expect(options).toHaveText([/^Inner Realm/, /^Bifrost/, /^Tiny/, /^Veiled/])
  await input.press('ArrowDown')
  await input.press('ArrowDown')
  await expect(options.nth(2)).toHaveAttribute('aria-selected', 'true')
  await input.press('Escape')
  await expect(dialog).toBeHidden()

  // a reader doesn't: and a world shown only from close up is zoomed to
  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await input.fill('veil')
  await expect(dialog).toContainText('Nothing goes by that name.')
  await input.fill('tiny')
  await input.press('Enter')
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toBeHidden()
  await expect(page.locator('[data-id="Tiny"]')).toHaveCount(1)

  await page.keyboard.press('ControlOrMeta+KeyK')
  await input.fill('asg')
  await input.press('Enter')
  await expect(page.getByRole('article', { name: 'Lore' }).getByRole('heading', { name: 'The Hall' })).toBeVisible()
})

test('routes: stops on the way, worlds to keep away from, and what is within reach', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Reach test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    const L = layer(0, 'Links')
    doc.maps[0].elements.push(
      worldEl('A', W, -300, 0),
      worldEl('B', W, 0, -150),
      worldEl('C', W, 300, 0),
      worldEl('D', W, 0, 150),
      worldEl('E', W, 500, 0),
      linkEl('ab', L, ['root', 'A'], ['root', 'B'], { costs: { 'm-days': 1 } }),
      linkEl('bc', L, ['root', 'B'], ['root', 'C'], { costs: { 'm-days': 1 } }),
      linkEl('ad', L, ['root', 'A'], ['root', 'D'], { costs: { 'm-days': 3 } }),
      linkEl('dc', L, ['root', 'D'], ['root', 'C'], { costs: { 'm-days': 3 } }),
      linkEl('ce', L, ['root', 'C'], ['root', 'E'], { costs: { 'm-days': 2 } }),
    )
  })
  await page.goto(`/#/p/${id}`)
  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('tab', { name: 'Route' }).click()
  await page.getByLabel('From', { exact: true }).selectOption({ label: 'A' })
  await page.getByLabel('To', { exact: true }).selectOption({ label: 'C' })
  const route = page.getByRole('region', { name: 'Route' })
  await expect(route.locator('li')).toHaveText(['A', 'B', 'C'])

  // keep away from B: the long way round, and B is marked on the map
  await page.getByLabel('Avoid', { exact: true }).selectOption({ label: 'B' })
  await expect(route.locator('li')).toHaveText(['A', 'D', 'C'])
  await expect(route.locator('.totals')).toHaveText('6 days')
  await expect(page.locator('.explore-overlay .avoid-mark')).toHaveCount(1)
  await page.getByRole('button', { name: 'Stop avoiding B' }).click()
  await expect(route.locator('li')).toHaveText(['A', 'B', 'C'])

  // a stop picked on the map, then one from the list after it
  await page.getByRole('button', { name: 'Pick a stop on the map' }).click()
  await page.locator('[data-id="D"] circle.body').click()
  await expect(page.getByLabel('Stop 1', { exact: true })).toHaveValue('D')
  await expect(route.locator('li')).toHaveText(['A', 'D', 'C'])
  await page.getByLabel('Add a stop', { exact: true }).selectOption({ label: 'E' })
  await expect(route.locator('li')).toHaveText(['A', 'D', 'C', 'E', 'C'])
  await page.getByRole('button', { name: 'Remove stop 2' }).click()
  await page.getByRole('button', { name: 'Remove stop 1' }).click()
  await expect(route.locator('li')).toHaveText(['A', 'B', 'C'])

  // what lies within so many days of A
  await page.getByRole('group', { name: 'Find' }).getByRole('button', { name: 'Reach' }).click()
  const reach = page.getByRole('region', { name: 'Reach' })
  await expect(reach).toContainText('Choose where to start')
  await page.getByLabel('Within').fill('2')
  await expect(reach.locator('.totals')).toHaveText('2 worlds within 2 days')
  await expect(reach.locator('li button')).toHaveText(['B', 'C'])
  await expect(page.locator('.explore-overlay .reach-stop')).toHaveCount(2)
  await page.getByLabel('Within').fill('5')
  await expect(reach.locator('li button')).toHaveText(['B', 'C', 'D', 'E'])
  await expect(reach.locator('li').nth(3)).toContainText('4 days')
  await page.getByLabel('Avoid', { exact: true }).selectOption({ label: 'B' })
  await expect(reach.locator('li button')).toHaveText(['D']) // C is 6 days round B

  // back to the route: it still keeps away from B
  await page.getByRole('group', { name: 'Find' }).getByRole('button', { name: 'Route' }).click()
  await expect(route.locator('li')).toHaveText(['A', 'D', 'C'])
  await expect(page.locator('.explore-overlay .reach-stop')).toHaveCount(0)
})

test('metric view: links colored by what they cost, closed ones dashed, links to other maps too', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Metric test', (doc, layer) => {
    const W = layer(0, 'Worlds')
    const L = layer(0, 'Links')
    doc.requirements = [{ id: 'key', name: 'Silver Key' }]
    doc.maps[0].elements.push(
      worldEl('A', W, -300, 0),
      worldEl('B', W, 0, -150),
      worldEl('C', W, 300, 0),
      worldEl('D', W, 0, 150),
      worldEl('Gate', W, -300, 250, { submapId: 'inner' }),
      linkEl('ab', L, ['root', 'A'], ['root', 'B'], { costs: { 'm-days': 1 } }),
      linkEl('bc', L, ['root', 'B'], ['root', 'C'], { costs: { 'm-days': 3 } }),
      linkEl('ad', L, ['root', 'A'], ['root', 'D'], { costs: { 'm-days': 2 }, requires: ['key'] }),
      linkEl('down', L, ['root', 'D'], ['inner', 'Hall']),
    )
    doc.maps.push({
      id: 'inner', name: 'Inner Realm', parent: { mapId: 'root', elementId: 'Gate', frame: { center: { x: 0, y: 0 }, radius: 200 } },
      background: { type: 'solid', color: '#14201f' },
      layers: [{ id: 'inner-worlds', name: 'Worlds', visible: true, locked: false, minZoom: null, maxZoom: null }],
      elements: [worldEl('Hall', 'inner-worlds', 0, 0)],
    })
  })
  await page.goto(`/#/p/${id}`)
  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('tab', { name: 'Route' }).click()
  const links = page.locator('.metric-overlay .metric-link')
  const line = (link: string) => page.locator(`[data-metric-link="${link}"] path:not(.metric-casing)`)
  await expect(links).toHaveCount(0)

  await page.getByLabel('Color links by').selectOption({ label: 'Travel time' })
  // the one into the submap is drawn too, into the Gate
  await expect(links).toHaveCount(4)
  await expect(line('bc')).toHaveAttribute('stroke', '#ffceb3') // the dearest
  await expect(line('ab')).toHaveAttribute('stroke', '#cb723f') // a third of the way up the ramp
  await expect(page.locator('.metric-overlay .closed')).toHaveCount(1)
  const key = page.getByRole('group', { name: 'Key to the link colors' })
  await expect(key).toContainText('0')
  await expect(key).toContainText('3 days')
  await expect(key).toContainText('Closed: needs what the traveller lacks')
  await page.getByLabel('Silver Key').check()
  await expect(page.locator('.metric-overlay .closed')).toHaveCount(0)

  // inside the submap, the same link leaves through a door
  await page.locator('[data-enter="inner"]').click()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toContainText('Inner Realm')
  await expect(links).toHaveCount(1)
  await expect(page.locator('[data-metric-link="down"]')).toHaveCount(1)

  await page.getByLabel('Color links by').selectOption({ label: 'Their own style' })
  await expect(page.locator('.metric-overlay')).toHaveCount(0)
})

