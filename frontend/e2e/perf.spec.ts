/**
 * Rendering budget on a large map: 1000 worlds and 1500 links, panned and zoomed one step per frame.
 * Opt-in, since it measures time: `npm run test:perf` (against the production build, see playwright.config.ts).
 *
 * Per frame it measures the main-thread work an input causes: from the wheel event (dispatched at the
 * start of a frame) through React's render and commit (synchronous: the camera lives in a zustand store)
 * to the end of that frame's style, layout and paint. Rasterization runs off the main thread and is not included.
 */
import { expect, test } from '@playwright/test'
import { createGeneratedProject } from './fixtures.ts'

const BUDGET_MS = 16

test.skip(!process.env.WORLDMAP_PERF, 'timing check: run it with npm run test:perf')

test('panning and zooming 1000 worlds and 1500 links stays within a frame', async ({ page, request }) => {
  test.setTimeout(120_000)
  const id = await createGeneratedProject(request, 'perf')
  await page.goto(`/#/p/${id}`)
  await expect(page.locator('.el-world')).toHaveCount(1000, { timeout: 30_000 })
  await expect(page.locator('.el-link')).toHaveCount(1500)

  const run = (zoomedIn: boolean) =>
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

  for (const zoomedIn of [false, true]) {
    const { pan, zoom } = await run(zoomedIn)
    const summary = `${zoomedIn ? 'zoomed in' : 'whole map'}: median main-thread work per frame: pan ${pan.toFixed(1)} ms, zoom ${zoom.toFixed(1)} ms`
    test.info().annotations.push({ type: 'perf', description: summary })
    console.log(summary)
    expect(pan, summary).toBeLessThan(BUDGET_MS)
    expect(zoom, summary).toBeLessThan(BUDGET_MS)
  }
})
