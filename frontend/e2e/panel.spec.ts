import { expect, test, type Page } from '@playwright/test'
import { createProjectWith, worldEl } from './fixtures.ts'
import { waitSaved } from './helpers.ts'

const panelWidth = async (page: Page) => (await page.locator('.sidepanel').boundingBox())!.width
const canvasWidth = async (page: Page) => (await page.getByTestId('canvas').boundingBox())!.width

test('the side panel resizes from its edge, folds away and back, and is remembered', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Panel test', () => {})
  await page.goto(`/#/p/${id}`)
  await expect(page.getByRole('tab', { name: 'Inspector' })).toBeVisible()
  expect(await panelWidth(page)).toBeCloseTo(320, 0)
  const canvasBefore = await canvasWidth(page)

  // dragged left, the edge widens the panel, and the map gives up the room
  const edge = page.getByRole('separator', { name: 'Resize panel' })
  const box = (await edge.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 100, box.y + 200, { steps: 5 })
  await page.mouse.up()
  expect(await panelWidth(page)).toBeCloseTo(420, 0)
  await expect.poll(() => canvasWidth(page)).toBeCloseTo(canvasBefore - 100, 0)

  // the arrows resize it too, and a double click goes back to the default
  await edge.focus()
  await page.keyboard.press('ArrowRight')
  expect(await panelWidth(page)).toBeCloseTo(404, 0)
  await edge.dblclick()
  expect(await panelWidth(page)).toBeCloseTo(320, 0)

  // folded away, the map takes the room; it stays so after a reload
  await page.getByRole('button', { name: 'Hide panel' }).click()
  await expect(page.getByRole('tab', { name: 'Inspector' })).toBeHidden()
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(canvasBefore + 250)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Show panel' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Inspector' })).toBeHidden()

  await page.getByRole('button', { name: 'Show panel' }).click()
  await expect(page.getByRole('tab', { name: 'Inspector' })).toBeVisible()
  expect(await panelWidth(page)).toBeCloseTo(320, 0)
  // and the explore panel is the same panel
  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('button', { name: 'Hide panel' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByRole('button', { name: 'Show panel' })).toBeVisible()
})

test('worlds picked with ⌘-click are edited together: shared values, Mixed where they differ, one undo', async ({ page, request }) => {
  const id = await createProjectWith(request, 'Many worlds', (doc, layer) => {
    const W = layer(0, 'Worlds')
    doc.maps[0].elements.push(worldEl('a', W, -200, 0), worldEl('b', W, 0, 0), worldEl('c', W, 200, 0, { radius: 50 }))
  })
  await page.goto(`/#/p/${id}`)
  const body = (world: string) => page.locator(`[data-id="${world}"] circle.body`)
  await body('a').click()
  await body('b').click({ modifiers: ['ControlOrMeta'] })
  await expect(page.getByRole('heading', { name: '2 worlds' })).toBeVisible()

  const radius = page.getByLabel('Radius')
  await expect(radius).toHaveValue('30')
  await radius.fill('45')
  await expect(body('a')).toHaveAttribute('r', '45')
  await expect(body('b')).toHaveAttribute('r', '45')
  await expect(body('c')).toHaveAttribute('r', '50')

  await page.getByLabel('World style').selectOption({ label: 'Infernal' })
  await page.getByLabel('Text style').selectOption({ index: 1 })
  await waitSaved(page)
  const saved = await (await request.get(`/api/projects/${id}`)).json()
  const worlds = saved.doc.maps[0].elements.filter((e: { kind: string }) => e.kind === 'world')
  expect(worlds.map((w: { styleId: string | null }) => w.styleId)).toEqual(['ws-infernal', 'ws-infernal', null])

  // ⌘-click again takes one away; with the third, the radius differs and says so
  await body('b').click({ modifiers: ['ControlOrMeta'] })
  await expect(page.getByRole('heading', { name: 'World', exact: true })).toBeVisible()
  await body('c').click({ modifiers: ['ControlOrMeta'] })
  await expect(radius).toHaveValue('')
  await expect(radius).toHaveAttribute('placeholder', 'Mixed')
  await expect(page.getByLabel('World style')).toHaveValue('\u0000mixed')
  await radius.fill('20')
  await expect(body('a')).toHaveAttribute('r', '20')
  await expect(body('c')).toHaveAttribute('r', '20')
  // the edit was one step: one undo puts both back
  await radius.blur()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(body('a')).toHaveAttribute('r', '45')
  await expect(body('c')).toHaveAttribute('r', '50')
})
