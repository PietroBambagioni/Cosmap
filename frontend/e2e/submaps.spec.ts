import { expect, test, type Locator, type Page } from '@playwright/test'
import { createProjectWith, linkEl, worldEl } from './fixtures.ts'
import { waitSaved } from './helpers.ts'

const submapOf = (id: string, name: string, parent: string, elements: unknown[]) => ({
  id,
  name,
  parent: { mapId: 'root', elementId: parent, frame: { center: { x: 0, y: 0 }, radius: 200 } },
  background: { type: 'solid', color: '#14201f' },
  layers: [{ id: `${id}-worlds`, name: 'Worlds', visible: true, locked: false, minZoom: null, maxZoom: null }],
  elements,
})

async function twoSubmaps(request: Parameters<typeof createProjectWith>[0]) {
  return createProjectWith(request, 'Submaps', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(worldEl('Hub', W, -200, 0, { submapId: 'inner' }), worldEl('Port', W, 200, 0, { submapId: 'side' }))
    doc.maps.push(
      submapOf('inner', 'Inner Realm', 'Hub', [worldEl('Gate', 'inner-worlds', -100, 0), worldEl('Throne', 'inner-worlds', 100, 0)]),
      submapOf('side', 'Side Realm', 'Port', [worldEl('Pier', 'side-worlds', 0, 0)]),
    )
  })
}

async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
  await page.mouse.up()
}

async function savedLinks(page: Page, id: string) {
  await waitSaved(page)
  const saved = await (await page.request.get(`/api/projects/${id}`)).json()
  return saved.doc.maps.flatMap((m: { id: string; elements: { kind: string; source?: unknown; target?: unknown }[] }) =>
    m.elements.filter((e) => e.kind === 'link').map((e) => ({ storedIn: m.id, source: e.source, target: e.target })),
  )
}

test('a link drawn onto a submap’s badge, or onto a map of the trail, asks which of its worlds it joins', async ({ page, request }) => {
  const id = await twoSubmaps(request)
  await page.goto(`/#/p/${id}`)
  await page.getByRole('button', { name: 'Link tool' }).click()

  await drag(page, page.locator('[data-id="Port"] circle.body'), page.locator('[data-enter="inner"]'))
  const picker = page.getByRole('dialog', { name: 'Link to a world in Inner Realm' })
  await expect(picker.getByRole('button')).toHaveText(['Gate', 'Throne'])
  await picker.getByRole('button', { name: 'Throne' }).click()
  await expect(picker).toBeHidden()
  await expect(page.locator('.el-exit')).toHaveCount(1)
  expect(await savedLinks(page, id)).toEqual([
    expect.objectContaining({ storedIn: 'root', source: { mapId: 'root', worldId: 'Port' }, target: { mapId: 'inner', worldId: 'Throne' } }),
  ])

  // inside the submap, the trail leads back up; Escape asks nothing
  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.locator('[data-enter="side"]').click()
  await page.getByRole('button', { name: 'Link tool' }).click()
  const root = page.getByRole('navigation', { name: 'Map trail' }).getByRole('button').first()
  await drag(page, page.locator('[data-id="Pier"] circle.body'), root)
  const up = page.getByRole('dialog', { name: /Link to a world in / })
  await expect(up.getByRole('button')).toHaveText(['Hub', 'Port'])
  await page.keyboard.press('Escape')
  await expect(up).toBeHidden()
  await drag(page, page.locator('[data-id="Pier"] circle.body'), root)
  await up.getByRole('button', { name: 'Hub' }).click()
  expect(await savedLinks(page, id)).toContainEqual(
    expect.objectContaining({ storedIn: 'side', source: { mapId: 'side', worldId: 'Pier' }, target: { mapId: 'root', worldId: 'Hub' } }),
  )
})

test('a world links to a world of any map, a sibling submap included', async ({ page, request }) => {
  const id = await twoSubmaps(request)
  await page.goto(`/#/p/${id}`)
  await page.locator('[data-enter="side"]').click()
  await page.locator('[data-id="Pier"] circle.body').click()
  const connect = page.getByLabel('Connect to a world in another map')
  expect(await connect.locator('optgroup').evaluateAll((groups) => groups.map((g) => g.getAttribute('label')))).toEqual([
    'Submaps (parent)',
    'Submaps › Inner Realm',
  ])
  await connect.selectOption({ label: 'Gate' })
  await expect(page.locator('.el-exit')).toHaveCount(1)
  // the server takes it: siblings may be linked
  expect(await savedLinks(page, id)).toEqual([
    expect.objectContaining({ storedIn: 'side', source: { mapId: 'side', worldId: 'Pier' }, target: { mapId: 'inner', worldId: 'Gate' } }),
  ])
  await page.locator('.el-exit .exit-badge').click()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toContainText('Inner Realm')
})

test('a submap is framed by its opener: links leave through doors that turn along the frame', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Doors', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(
      worldEl('Hub', W, 0, 0, { submapId: 'inner' }),
      worldEl('East', W, 300, 0),
      linkEl('out', layer(0, 'Links'), ['root', 'East'], ['inner', 'Gate']),
    )
    doc.maps.push(submapOf('inner', 'Inner Realm', 'Hub', [worldEl('Gate', 'inner-worlds', 0, 0)]))
  })
  await page.goto(`/#/p/${id}`)
  await page.locator('[data-enter="inner"]').click()
  // the ring is named after Hub; the way to East leaves on the east side
  await expect(page.locator('.frame textPath')).toHaveText('HUB')
  const door = page.locator('.door[data-exit-world="East"]')
  const frame = (await page.locator('.frame-hit').boundingBox())!
  let at = (await door.locator('circle').boundingBox())!
  const center = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }
  expect(Math.abs(at.y + at.height / 2 - center.y)).toBeLessThan(2)
  expect(at.x + at.width / 2 - center.x).toBeGreaterThan(frame.width / 2 - 20)

  // dragged round to the bottom, the door stays there: the end handle points down
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height + 30, { steps: 6 })
  await page.mouse.up()
  at = (await door.locator('circle').boundingBox())!
  expect(Math.abs(at.x + at.width / 2 - center.x)).toBeLessThan(2)
  expect(at.y + at.height / 2 - center.y).toBeGreaterThan(frame.height / 2 - 20)
  await waitSaved(page)
  const saved = await (await page.request.get(`/api/projects/${id}`)).json()
  const handle = saved.doc.maps[0].elements.find((e: { id: string }) => e.id === 'out').targetHandle
  expect(handle.x).toBeCloseTo(0, 3)
  expect(handle.y).toBeGreaterThan(0)

  // the frame is edited with nothing selected, and a click on the door leads through it
  await expect(page.getByLabel('Frame radius')).toHaveValue('200')
  await page.getByRole('button', { name: 'Fit to content' }).click()
  await expect(page.getByLabel('Frame radius')).toHaveValue('90')
  await door.locator('text').click()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toBeHidden()
  // a link drawn onto the ring joins a world of the parent map
  await page.getByRole('button', { name: 'Fit map' }).click()
  await page.locator('[data-enter="inner"]').click()
  await page.getByRole('button', { name: 'Link tool' }).click()
  await drag(page, page.locator('[data-id="Gate"] circle.body'), page.locator('.frame-name'))
  await expect(page.getByRole('dialog', { name: 'Link to a world in Doors' })).toBeVisible()
})

test('zooming into a world shows its submap within it, then goes inside; zooming out comes back', async ({ page, request }) => {
  const id = await twoSubmaps(request)
  await page.goto(`/#/p/${id}`)
  const canvas = (await page.getByTestId('canvas').boundingBox())!
  const hub = page.locator('[data-id="Hub"] circle.body')
  const trail = page.getByRole('navigation', { name: 'Map trail' })
  await expect(page.locator('.submap-preview')).toHaveCount(0)
  await page.keyboard.down('Control')
  let entered = false
  for (let i = 0; i < 30 && !entered; i++) {
    const box = (await hub.boundingBox().catch(() => null)) ?? null
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -40)
    if (i === 3) await expect(page.locator('.submap-preview [data-id="Throne"]')).toBeAttached()
    entered = await trail.isVisible()
  }
  expect(entered).toBe(true)
  await expect(trail).toContainText('Inner Realm')
  await expect(page.locator('.frame')).toHaveCount(1)
  for (let i = 0; i < 30 && (await trail.isVisible()); i++) {
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2)
    await page.mouse.wheel(0, 40)
  }
  await page.keyboard.up('Control')
  await expect(trail).toBeHidden()
  await expect(page.locator('[data-id="Port"]')).toHaveCount(1)
})

test('selected worlds move into a new submap; the maps tab lists, renames and opens it', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Moving', (doc, layer) => {
    const W = layer(0, 'Worlds')
    const L = layer(0, 'Links')
    doc.maps[0].elements.push(
      worldEl('A', W, -100, 0),
      worldEl('B', W, 100, 0),
      worldEl('C', W, 400, 0),
      linkEl('ab', L, ['root', 'A'], ['root', 'B']),
      linkEl('bc', L, ['root', 'B'], ['root', 'C']),
    )
  })
  await page.goto(`/#/p/${id}`)
  await page.locator('[data-id="A"] circle.body').click()
  await page.locator('[data-id="B"] circle.body').click({ modifiers: ['ControlOrMeta'] })
  await page.getByLabel('Move to a submap').selectOption({ label: 'A new submap, opened here' })
  // a new world stands where they were, and opens them; the link to C now crosses into it
  await expect(page.locator('[data-id="A"]')).toHaveCount(0)
  await expect(page.getByLabel('World name')).toHaveValue('New submap')
  await expect(page.locator('[data-enter]')).toHaveCount(1)
  await waitSaved(page)
  const saved = await (await page.request.get(`/api/projects/${id}`)).json()
  const sub = saved.doc.maps[1]
  expect(sub.elements.map((e: { id: string }) => e.id)).toEqual(['A', 'B', 'ab'])
  expect(sub.parent.frame.center).toEqual({ x: 0, y: 0 })
  expect(saved.doc.maps[0].elements.find((e: { id: string }) => e.id === 'bc').source).toEqual({ mapId: sub.id, worldId: 'B' })

  await page.getByRole('tab', { name: 'Maps' }).click()
  const tree = page.getByRole('tree', { name: 'Maps' })
  await expect(tree.getByRole('treeitem')).toHaveCount(2)
  await expect(tree.getByRole('treeitem').nth(1)).toContainText('Inside New submap · 3 elements')
  await tree.getByLabel('Name of New submap').fill('The Hollow')
  await tree.getByRole('button', { name: 'Open The Hollow' }).click()
  await expect(page.getByRole('navigation', { name: 'Map trail' })).toContainText('The Hollow')
  await expect(page.locator('[data-id="A"]')).toHaveCount(1)
})
