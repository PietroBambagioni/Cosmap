import { describe, expect, it } from 'vitest'
import { blurredBand, discGlow, glowLayers, type GlowLayer, type GlowSpec } from './glow'

/** The opacity the stacked layers give at `x` from the source's edge. */
function stacked(layers: GlowLayer[], x: number): number {
  return 1 - layers.filter((l) => l.spread >= x).reduce((clear, l) => clear * (1 - l.opacity), 1)
}

describe('blurredBand', () => {
  it('is half at a broad edge, and falls off as the normal tail', () => {
    expect(blurredBand(0, Infinity, 3)).toBeCloseTo(0.5, 6)
    expect(blurredBand(3, Infinity, 3)).toBeCloseTo(0.158655, 5)
    expect(blurredBand(-6, Infinity, 3)).toBeCloseTo(0.97725, 5)
  })

  it('is fainter about a thin line, by about its width over sigma root 2 pi', () => {
    expect(blurredBand(-0.15, 0.3, 3)).toBeCloseTo(0.3 / (3 * Math.sqrt(2 * Math.PI)), 4)
    expect(blurredBand(0, 3, 3)).toBeCloseTo(0.341345, 5)
  })
})

describe('glowLayers', () => {
  const specs: GlowSpec[] = [
    { sigma: 3, opacity: 0.35, thickness: 3 },
    { sigma: 3, opacity: 0.6, thickness: 10, inner: 3 },
    { sigma: 4, opacity: 0.5, thickness: Infinity },
    { sigma: 14, opacity: 0.22, thickness: 92, inner: 60 },
    { sigma: 2, opacity: 1, thickness: Infinity, inner: 10 },
  ]

  it.each(specs)('stacks to the blurred source within half a step: %o', (spec) => {
    const layers = glowLayers(spec)
    const from = -Math.min(spec.inner ?? 0, spec.thickness / 2, 3 * spec.sigma)
    const peak = spec.opacity * blurredBand(from, spec.thickness, spec.sigma)
    const halfStep = peak / layers.length / 2
    for (let x = from; x < from + 8 * spec.sigma; x += spec.sigma / 50) {
      expect(Math.abs(stacked(layers, x) - spec.opacity * blurredBand(x, spec.thickness, spec.sigma))).toBeLessThanOrEqual(halfStep + 1e-6)
    }
  })

  it('takes as many layers as keep each step faint, and no more than 16', () => {
    for (const spec of specs) {
      const layers = glowLayers(spec)
      expect(layers.length).toBeLessThanOrEqual(16)
      const levels = layers.map((l) => stacked(layers, l.spread))
      const steps = levels.map((level, i) => level - (levels[i - 1] ?? 0))
      if (layers.length < 16) expect(Math.max(...steps)).toBeLessThanOrEqual(0.02 + 1e-9)
      // outermost first, each layer inside the one before it
      for (let i = 1; i < layers.length; i++) expect(layers[i]!.spread).toBeLessThan(layers[i - 1]!.spread)
      for (const l of layers) expect(l.opacity).toBeGreaterThan(0)
    }
  })

  it('shrinks the source only as far as asked, and never past a band', () => {
    expect(glowLayers({ sigma: 3, opacity: 0.5, thickness: Infinity }).every((l) => l.spread > 0)).toBe(true)
    const line = glowLayers({ sigma: 3, opacity: 0.6, thickness: 10, inner: 20 })
    expect(Math.min(...line.map((l) => l.spread))).toBeGreaterThanOrEqual(-5)
  })

  it('is the source itself with no blur, and nothing when too faint to see', () => {
    expect(glowLayers({ sigma: 0, opacity: 0.3, thickness: Infinity })).toEqual([{ spread: 0, opacity: 0.3 }])
    expect(glowLayers({ sigma: 3, opacity: 0, thickness: Infinity })).toEqual([])
    expect(glowLayers({ sigma: 30, opacity: 0.05, thickness: 0.1 })).toEqual([])
  })
})

describe('discGlow', () => {
  it('fades from inside the world to nothing at 3 sigma past the blurred disc', () => {
    const { reach, stops } = discGlow(30, 8, 0.5)
    expect(reach).toBe(46)
    expect(stops[0]!.offset).toBeCloseTo(26 / 46, 9)
    expect(stops.at(-1)!.offset).toBe(1)
    expect(stops.at(-1)!.opacity).toBeLessThan(0.001)
    // at the blurred disc's own edge, half the glow
    const edge = stops.reduce((best, s) => (Math.abs(s.offset * reach - 34) < Math.abs(best.offset * reach - 34) ? s : best))
    expect(edge.opacity).toBeGreaterThan(0.2)
    for (let i = 1; i < stops.length; i++) expect(stops[i]!.opacity).toBeLessThan(stops[i - 1]!.opacity)
  })
})
