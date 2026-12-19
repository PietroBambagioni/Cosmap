/** Patterns that know a shape's edge: the signed distance from it, the astral sea, a hatched band, stippled dust. */
import { cellSize, gradientNoise, isolineSegments, mulberry32, polylinePath, type Grid } from './contours'
import { inflateRect, pointsRect, type Rect } from './geometry'
import type { Point } from './types'

/** Upper bound on the dots a pattern tries, so a huge shape stays cheap (its dots get sparser instead). */
const MAX_DOT_TRIES = 60_000

/** "No target here" for the distance transform; finite, as in the original algorithm. */
const FAR = 1e20

/**
 * Signed distance from the closed polygon `outline` at every point of a grid over `area`:
 * positive inside, negative outside, accurate to about half a cell. The grid must reach outside the polygon.
 * Scanline rasterisation, then an exact Euclidean distance transform: linear in the number of cells.
 */
export function signedDistance(outline: readonly Point[], area: Rect, cell: number): Grid {
  const cols = Math.ceil(area.w / cell) + 1
  const rows = Math.ceil(area.h / cell) + 1
  const inside = insideMask(outline, area.x, area.y, cell, cols, rows)
  const outside = inside.map((v) => 1 - v)
  const toOutside = squaredDistance(outside, cols, rows)
  const toInside = squaredDistance(inside, cols, rows)
  const values = new Float64Array(cols * rows)
  for (let i = 0; i < values.length; i++) {
    // the edge lies between a sample and its neighbour: half a cell from each
    values[i] = inside[i] ? (Math.sqrt(toOutside[i]!) - 0.5) * cell : -(Math.sqrt(toInside[i]!) - 0.5) * cell
  }
  return { x: area.x, y: area.y, cell, cols, rows, values }
}

/** The grid's value at any point, bilinear; points off the grid take the nearest edge value. */
export function valueAt(grid: Grid, x: number, y: number): number {
  const { cols, rows, values } = grid
  const fx = Math.min(Math.max((x - grid.x) / grid.cell, 0), cols - 1)
  const fy = Math.min(Math.max((y - grid.y) / grid.cell, 0), rows - 1)
  const c = Math.min(Math.floor(fx), cols - 2)
  const r = Math.min(Math.floor(fy), rows - 2)
  const u = fx - c
  const v = fy - r
  const top = values[r * cols + c]! * (1 - u) + values[r * cols + c + 1]! * u
  const bottom = values[(r + 1) * cols + c]! * (1 - u) + values[(r + 1) * cols + c + 1]! * u
  return top * (1 - v) + bottom * v
}

/** Grid points inside the polygon (even-odd rule), row by row. */
function insideMask(outline: readonly Point[], x0: number, y0: number, cell: number, cols: number, rows: number): Uint8Array {
  const mask = new Uint8Array(cols * rows)
  const xs: number[] = []
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * cell
    xs.length = 0
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const a = outline[i]!
      const b = outline[j]!
      if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
    }
    xs.sort((p, q) => p - q)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil((xs[k]! - x0) / cell))
      const to = Math.min(cols - 1, Math.floor((xs[k + 1]! - x0) / cell))
      for (let c = from; c <= to; c++) mask[r * cols + c] = 1
    }
  }
  return mask
}

/** Squared distance, in cells, from every grid point to the nearest one set in `target` (Felzenszwalb–Huttenlocher). */
function squaredDistance(target: Uint8Array, cols: number, rows: number): Float64Array {
  const out = new Float64Array(cols * rows)
  for (let i = 0; i < out.length; i++) out[i] = target[i] ? 0 : FAR
  const n = Math.max(cols, rows)
  const f = new Float64Array(n)
  const d = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) f[r] = out[r * cols + c]!
    lowerEnvelope(f, rows, d, v, z)
    for (let r = 0; r < rows; r++) out[r * cols + c] = d[r]!
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) f[c] = out[r * cols + c]!
    lowerEnvelope(f, cols, d, v, z)
    for (let c = 0; c < cols; c++) out[r * cols + c] = d[c]!
  }
  return out
}

/** One-dimensional squared distance transform of `f[0..n)` into `d`, via the lower envelope of parabolas. */
function lowerEnvelope(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  const meet = (q: number, p: number) => (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p)
  let k = 0
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1; q < n; q++) {
    let s = meet(q, v[k]!)
    while (s <= z[k]!) {
      k--
      s = meet(q, v[k]!)
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++
    d[q] = (q - v[k]!) ** 2 + f[v[k]!]!
  }
}

/** How many ways the sea's bands of lines run. */
const SEA_FLOWS = 3

export interface SeaPattern {
  /** The frayed coast: closed rings, to be filled (even-odd) with the base color. */
  coast: string
  /** Bands of wavy parallel lines, each running its own way, cut at the coast. */
  lines: string
  /** Specks scattered over the sea, a few drifting past the coast. */
  dots: string
  /** The spacing of the lines. */
  gap: number
}

/**
 * The astral sea: bands of wavy parallel lines, each running its own way, that meet at an angle in crests and
 * run on to a coast frayed from the outline by noise, with specks scattered over them. All of it plain
 * geometry, computed once: no filter or mask for the browser to redo on every frame.
 * Null for an outline that encloses nothing.
 */
export function seaPattern(outline: readonly Point[], scale: number, seed: number): SeaPattern | null {
  const shape = pointsRect(outline)
  if (!shape || outline.length < 3 || shape.w <= 0 || shape.h <= 0 || scale <= 0) return null
  const spacing = 9 * scale
  const bounds = inflateRect(shape, spacing * 3)
  const cell = cellSize(bounds, spacing / 3)
  // on a coarse grid, lines closer than a cell would be drawn as chords: space them out instead
  const gap = Math.max(spacing, cell * 2)
  const distance = signedDistance(outline, bounds, cell)
  const { cols, rows } = distance
  const random = mulberry32(seed)
  const heading = random() * Math.PI
  const flows = Array.from({ length: SEA_FLOWS }, (_, k) => {
    // the bands turn 25 to 40 degrees from one to the next, so where two meet their lines form a crest
    const angle = heading + (k - (SEA_FLOWS - 1) / 2) * (0.45 + 0.25 * random())
    const nx = Math.cos(angle) / gap
    const ny = Math.sin(angle) / gap
    const swell = gradientNoise(seed + 11 * k + 1)
    const wave = gradientNoise(seed + 11 * k + 2)
    const chop = gradientNoise(seed + 11 * k + 3)
    const reach = gradientNoise(seed + 11 * k + 4)
    const swellFreq = 1 / (gap * 20)
    const waveFreq = 1 / (gap * 6)
    const chopFreq = 1 / (gap * 2.2)
    const reachFreq = 1 / (gap * 30)
    return {
      // lines where this crosses whole numbers: `gap` apart, bent by a long swell, waves and a short chop,
      // together too gentle to ever turn them back, so no line closes on itself
      phase: (x: number, y: number) =>
        x * nx + y * ny + 2.5 * swell(x * swellFreq, y * swellFreq) + 1.2 * wave(x * waveFreq, y * waveFreq) + 0.15 * chop(x * chopFreq, y * chopFreq),
      // shifted off the other bands' lattice: gradient noise is zero on its lattice, and three of them sharing
      // one would draw their borders along its straight lines
      reach: (x: number, y: number) => reach(x * reachFreq + 0.37 * k, y * reachFreq + 0.61 * k),
    }
  })
  // the coast: the outline frayed by noise, by up to about a line either way. The noise is only needed where it
  // can move a sample across the coast, and the grid's rim stays at sea, so that every ring of the coast closes
  const frays = [gradientNoise(seed + 101), gradientNoise(seed + 102), gradientNoise(seed + 103)] as const
  const frayFreqs = [1 / (gap * 5), 1 / (gap * 1.8), 1 / (gap * 0.8)] as const
  const coast = new Float64Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      const d = distance.values[i]!
      if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) coast[i] = Math.min(d, -gap)
      else if (Math.abs(d) > gap * 2) coast[i] = d
      else {
        const x = bounds.x + c * cell
        const y = bounds.y + r * cell
        const [f0, f1, f2] = frayFreqs
        coast[i] = d + gap * (0.9 * frays[0](x * f0, y * f0) + 0.45 * frays[1](x * f1, y * f1) + 0.3 * frays[2](x * f2, y * f2))
      }
    }
  }
  // the coast's only crossing of a whole number is 0
  const coastLevels = coast.map((v) => Math.max(-0.5, Math.min(0.5, v / (gap * 2))))
  const coastPath = polylinePath(isolineSegments({ ...distance, values: coastLevels }), cell * 0.1)
  // each sample near the sea belongs to the band that reaches furthest there
  const NO_BAND = 255
  const band = new Uint8Array(cols * rows).fill(NO_BAND)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      if (coast[i]! < -gap * 2) continue
      const x = bounds.x + c * cell
      const y = bounds.y + r * cell
      let best = -Infinity
      for (let k = 0; k < flows.length; k++) {
        const v = flows[k]!.reach(x, y)
        if (v > best) {
          best = v
          band[i] = k
        }
      }
    }
  }
  const wet = (i: number) => coast[i]! >= 0 || coast[i + 1]! >= 0 || coast[i + cols]! >= 0 || coast[i + cols + 1]! >= 0
  const lines = flows.map((flow, k) => {
    const keep = (c: number, r: number) => band[r * cols + c] === k && wet(r * cols + c)
    // the band's field, sampled once at each corner of its own cells and nowhere else
    const values = new Float64Array(cols * rows).fill(Number.NaN)
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        if (!keep(c, r)) continue
        for (const i of [r * cols + c, r * cols + c + 1, (r + 1) * cols + c, (r + 1) * cols + c + 1]) {
          if (Number.isNaN(values[i])) values[i] = flow.phase(bounds.x + (i % cols) * cell, bounds.y + Math.floor(i / cols) * cell)
        }
      }
    }
    // joined up band by band: where two bands meet, their lines cross the same grid edges but must not join
    return polylinePath(isolineSegments({ ...distance, values }, keep, coast), gap * 0.012)
  })
  const dots = scatter({ ...distance, values: coast }, bounds, gap * 1.1, mulberry32(seed ^ 0x5ea), (d) => (d > 0 ? 0.18 : d < -gap * 3 ? 0 : 0.18 * Math.exp(d / (gap * 0.8))), gap * 0.08, gap * 0.45)
  return { coast: coastPath, lines: lines.join(''), dots, gap }
}

export interface HatchBand {
  /** Closed rings around the shape's middle, more than a band's width from its edge (fill them even-odd). */
  middle: string
  /** Everything above, and the shape, lies in here. */
  bounds: Rect
}

/**
 * The middle of a shape that a band along its edge leaves: the band about 22 * `scale` wide, its inner edge
 * wavering by noise. Null for an outline that encloses nothing.
 */
export function hatchBand(outline: readonly Point[], scale: number, seed: number): HatchBand | null {
  const shape = pointsRect(outline)
  if (!shape || outline.length < 3 || shape.w <= 0 || shape.h <= 0 || scale <= 0) return null
  const band = 22 * scale
  const bounds = inflateRect(shape, band / 2)
  const cell = cellSize(bounds, band / 5)
  const distance = signedDistance(outline, bounds, cell)
  const waver = gradientNoise(seed)
  const freq = 1 / (band * 2)
  // the band's inner edge is the only crossing of a whole number, at 0
  const values = distance.values.map((d, i) => {
    const x = bounds.x + (i % distance.cols) * cell
    const y = bounds.y + Math.floor(i / distance.cols) * cell
    const limit = d <= 0 ? band : band * (1 + 0.4 * waver(x * freq, y * freq))
    return Math.max(-0.5, Math.min(0.5, (d - limit) / band))
  })
  return { middle: polylinePath(isolineSegments({ ...distance, values }), cell * 0.1), bounds }
}

export interface StipplePattern {
  dots: string
  bounds: Rect
}

/** Dots, dense along the inside of the edge and thinning towards the middle. Null for an outline that encloses nothing. */
export function stipplePattern(outline: readonly Point[], scale: number, seed: number): StipplePattern | null {
  const shape = pointsRect(outline)
  if (!shape || outline.length < 3 || shape.w <= 0 || shape.h <= 0 || scale <= 0) return null
  const falloff = 16 * scale
  const bounds = inflateRect(shape, falloff / 2)
  const distance = signedDistance(outline, bounds, cellSize(bounds, falloff / 4))
  const dots = scatter(distance, shape, 3.5 * scale, mulberry32(seed), (d) => (d <= 0 ? 0 : 0.08 + 0.85 * Math.exp(-d / falloff)), 0.45 * scale, 1.55 * scale)
  return { dots, bounds }
}

/**
 * Path data for dots tried on a jittered grid of `pitch` over `area` (coarser if there would be too many
 * tries), each kept with probability `density(distance)`; radii between `rMin` and `rMax`, mostly small.
 */
function scatter(distance: Grid, area: Rect, pitch: number, random: () => number, density: (d: number) => number, rMin: number, rMax: number): string {
  const step = Math.max(pitch, Math.sqrt((area.w * area.h) / MAX_DOT_TRIES))
  const fmt = (n: number) => (Math.round(n * 10) / 10).toString()
  const parts: string[] = []
  for (let y = area.y; y < area.y + area.h; y += step) {
    for (let x = area.x; x < area.x + area.w; x += step) {
      const px = x + random() * step
      const py = y + random() * step
      const keep = random() < density(valueAt(distance, px, py))
      const size = random()
      if (!keep) continue
      const r = Math.round((rMin + (rMax - rMin) * size ** 3) * 100) / 100
      // a circle as two arcs: one path element for every dot
      parts.push(`M${fmt(px - r)} ${fmt(py)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`)
    }
  }
  return parts.join('')
}
