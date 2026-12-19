/**
 * Glows as vector shapes rather than an SVG blur. Safari runs SVG filters on the CPU over the whole filter region in
 * screen pixels, a cost that grows with the zoom squared; a stack of faint copies of the shape, each grown a little
 * further, costs what any shape costs. The stack is fitted to the Gaussian blur the glows were drawn with before.
 */

/** The standard normal CDF, by the error function (Abramowitz & Stegun 7.1.26: absolute error below 1.5e-7). */
function normalCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * z)
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t
  const erf = 1 - poly * Math.exp(-z * z)
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
}

/**
 * How strong a band `thickness` wide, blurred by `sigma`, is at `x` from its edge (x > 0 outside, x < 0 inside).
 * A broad shape's edge is a band of infinite thickness.
 */
export function blurredBand(x: number, thickness: number, sigma: number): number {
  const far = Number.isFinite(thickness) ? normalCdf((x + thickness) / sigma) : 1
  return far - normalCdf(x / sigma)
}

export interface GlowSpec {
  /** The blur the glow stands for. */
  sigma: number
  opacity: number
  /** Of what glows: a line's width, a bead's size, Infinity for a broad shape. */
  thickness: number
  /** How far inside its edge the glow shows, where the body drawn over it leaves it uncovered. */
  inner?: number
}

export interface GlowLayer {
  /** How far the source grows for this layer; less than 0 shrinks it. */
  spread: number
  opacity: number
}

/** The most opacity one layer adds: fainter steps don't show as bands. */
const STEP = 0.02
const MAX_LAYERS = 16

/**
 * The layers, outermost first, that stacked (each the source grown by its spread, at its opacity) step down the
 * blurred profile of the source in equal steps of opacity: each step where the blur crosses the step's middle.
 */
export function glowLayers({ sigma, opacity, thickness, inner = 0 }: GlowSpec): GlowLayer[] {
  if (opacity <= 0) return []
  if (sigma <= 0) return [{ spread: 0, opacity }]
  // deeper than 3 sigma a broad shape's blur is solid already; a band shrinks to nothing at half its thickness
  const from = -Math.min(inner, thickness / 2, 3 * sigma)
  const top = blurredBand(from, thickness, sigma)
  const peak = opacity * top
  if (peak < STEP / 4) return []
  const n = Math.min(MAX_LAYERS, Math.ceil(peak / STEP))
  // the opacity of the stack where layers j..n cover it
  const level = (j: number) => (j > n ? 0 : (peak * (n - j + 1)) / n)
  const layers: GlowLayer[] = []
  for (let j = n; j >= 1; j--) {
    const target = (top * (n - j + 0.5)) / n
    layers.push({ spread: crossing(target, from, thickness, sigma), opacity: 1 - (1 - level(j)) / (1 - level(j + 1)) })
  }
  return layers
}

/** Where, outside `from`, the blurred band falls to `target`: it only falls from there on. */
function crossing(target: number, from: number, thickness: number, sigma: number): number {
  let lo = from
  let hi = from + 9 * sigma
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2
    if (blurredBand(mid, thickness, sigma) > target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export interface DiscGlow {
  /** The radius the glow fades out at. */
  reach: number
  /** Gradient stops from the centre (offset 0) to the reach (1). */
  stops: { offset: number; opacity: number }[]
}

/**
 * A world's glow as a radial gradient: the disc `radius + glow / 2` blurred by `glow / 2`, as the filter drew it,
 * from just inside the world (which covers the rest) out.
 */
export function discGlow(radius: number, glow: number, opacity: number): DiscGlow {
  const sigma = glow / 2
  const disc = radius + sigma
  const reach = disc + 3 * sigma
  const from = Math.max(0, radius - sigma)
  const count = 16
  const stops = Array.from({ length: count + 1 }, (_, i) => {
    const r = from + ((reach - from) * i) / count
    return { offset: r / reach, opacity: opacity * blurredBand(r - disc, 2 * disc, sigma) }
  })
  return { reach, stops }
}
