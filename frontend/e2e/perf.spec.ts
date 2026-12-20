/**
 * Rendering budget on a large map: 1000 worlds and 1500 links, panned and zoomed one step per frame.
 * Opt-in, since it measures time: `npm run test:perf` (against the production build, see playwright.config.ts).
 *
 * Per frame it measures the main-thread work an input causes: from the wheel event (dispatched at the
 * start of a frame) through React's render and commit (synchronous: the camera lives in a zustand store)
 * to the end of that frame's style, layout and paint. Rasterization runs off the main thread and is not included.
 */
import { expect, test, type Page } from '@playwright/test'
import { createGeneratedProject } from './fixtures.ts'

const BUDGET_MS = 16
/** At rest, the motion may take half a frame: the rest is left for the reader's own panning and zooming. */
const MOTION_BUDGET_MS = 8

test.skip(!process.env.WORLDMAP_PERF, 'timing check: run it with npm run test:perf')

test('panning and zooming 1000 worlds and 1500 links stays within a frame', async ({ page, request }) => {
  test.setTimeout(120_000)
  const id = await createGeneratedProject(request, 'perf')
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world')).toHaveCount(1000, { timeout: 30_000 })
  await expect(page.locator('.el-link')).toHaveCount(1500)

  for (const zoomedIn of [false, true]) {
    const { pan, zoom } = await inputWork(page, zoomedIn)
    const summary = `${zoomedIn ? 'zoomed in' : 'whole map'}: median main-thread work per frame: pan ${pan.toFixed(1)} ms, zoom ${zoom.toFixed(1)} ms`
    test.info().annotations.push({ type: 'perf', description: summary })
    console.log(summary)
    expect(pan, summary).toBeLessThan(BUDGET_MS)
    expect(zoom, summary).toBeLessThan(BUDGET_MS)
  }
})

/** The median main-thread work per frame of panning, and of zooming, one wheel step a frame; zoomed in first if asked. */
const inputWork = (page: Page, zoomedIn: boolean) =>
  page.evaluate(async (zoomedIn) => {
    const svg = document.querySelector<SVGSVGElement>('svg[data-testid="canvas"]')!
    const rect = svg.getBoundingClientRect()
    const at = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
    const wheel = (init: WheelEventInit) => svg.dispatchEvent(new WheelEvent('wheel', { ...at, bubbles: true, cancelable: true, ...init }))
    const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
    const afterFrame = () => new Promise<number>((resolve) => setTimeout(() => resolve(performance.now()), 0))
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]!
    const measure = async (step: (i: number) => void) => {
      const work: number[] = []
      for (let i = 0; i < 120; i++) {
        await frame()
        const t0 = performance.now()
        step(i)
        work.push((await afterFrame()) - t0)
      }
      return median(work)
    }
    if (zoomedIn) for (let i = 0; i < 6; i++) wheel({ deltaY: -50, ctrlKey: true })
    await frame()
    return {
      pan: await measure((i) => wheel({ deltaX: 30 * Math.cos(i / 10), deltaY: 30 * Math.sin(i / 10) })),
      zoom: await measure((i) => wheel({ deltaY: (i % 40 < 20 ? -1 : 1) * 12, ctrlKey: true })),
    }
  }, zoomedIn)

test('at rest in Explore mode, 1500 flowing links and 1000 breathing glows stay within half a frame', async ({ page, request }) => {
  test.setTimeout(120_000)
  // the worst case: everything moves
  const id = await createGeneratedProject(request, 'perf', (doc) => {
    for (const style of doc.styles.link) style.look.flow = 40
    for (const style of doc.styles.world) Object.assign(style.look, { pulse: 4, glow: { color: '#f2c45a', radius: 8, opacity: 0.5 } })
  })
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world')).toHaveCount(1000, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Explore' }).click()
  await expect(page.getByRole('button', { name: 'Pause the motion' })).toBeVisible()

  // main-thread work per frame while nothing is touched: style, layout, paint and script, as Chrome counts it
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!.value
  const atRest = async () => {
    const before = await busy()
    const frames: number = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let n = 0
          const t0 = performance.now()
          const tick = () => (++n, performance.now() - t0 < 2000 ? requestAnimationFrame(tick) : resolve(n))
          requestAnimationFrame(tick)
        }),
    )
    return { work: (((await busy()) - before) * 1000) / frames, fps: frames / 2 }
  }
  const pause = page.getByRole('button', { name: 'Pause the motion' })
  const play = page.getByRole('button', { name: 'Play the motion' })

  for (const zoomedIn of [false, true]) {
    if (zoomedIn) for (let i = 0; i < 6; i++) await page.keyboard.press('ControlOrMeta+=')
    const moving = await atRest()
    await pause.click()
    const still = await atRest()
    await play.click()
    const counts = `${await page.locator('.flow').count()} flows, ${await page.locator('.pulse').count()} pulses`
    const summary =
      `${zoomedIn ? 'zoomed in' : 'whole map'}: main-thread work per frame at rest: ` +
      `${moving.work.toFixed(1)} ms moving (${counts}, ${moving.fps.toFixed(0)} fps), ${still.work.toFixed(1)} ms paused`
    test.info().annotations.push({ type: 'perf', description: summary })
    console.log(summary)
    expect(moving.work, summary).toBeLessThan(MOTION_BUDGET_MS)
    // what the main thread doesn't count, the compositor's raster of what moves, shows as frames lost
    expect(moving.fps, summary).toBeGreaterThan(50)
  }

  // the reader's own panning and zooming, over the motion
  const { pan, zoom } = await inputWork(page, false)
  const summary = `zoomed in, moving: median main-thread work per frame: pan ${pan.toFixed(1)} ms, zoom ${zoom.toFixed(1)} ms`
  test.info().annotations.push({ type: 'perf', description: summary })
  console.log(summary)
  expect(pan, summary).toBeLessThan(BUDGET_MS)
  expect(zoom, summary).toBeLessThan(BUDGET_MS)
})
