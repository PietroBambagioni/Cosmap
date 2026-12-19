/** Contour lines of seeded gradient noise: concentric whorls and flowing ridges, like a fingerprint. */
import type { Rect } from './geometry'

/** A small deterministic PRNG, so a seed always gives the same pattern. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 2D gradient noise in about [-0.7, 0.7], smooth everywhere. */
export function gradientNoise(seed: number): (x: number, y: number) => number {
  const random = mulberry32(seed)
  const perm = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[perm[i], perm[j]] = [perm[j]!, perm[i]!]
  }
  const angles = perm.map(() => random() * Math.PI * 2)
  const gx = angles.map(Math.cos)
  const gy = angles.map(Math.sin)
  const hash = (i: number, j: number) => perm[(perm[i & 255]! + j) & 255]!
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const dot = (i: number, j: number, dx: number, dy: number) => {
    const h = hash(i, j)
    return gx[h]! * dx + gy[h]! * dy
  }
  return (x, y) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const fx = x - i
    const fy = y - j
    const u = fade(fx)
    const v = fade(fy)
    const a = dot(i, j, fx, fy) + u * (dot(i + 1, j, fx - 1, fy) - dot(i, j, fx, fy))
    const b = dot(i, j + 1, fx, fy - 1) + u * (dot(i + 1, j + 1, fx - 1, fy - 1) - dot(i, j + 1, fx, fy - 1))
    return a + v * (b - a)
  }
}

/** Upper bound on grid cells, so a texture over a huge area stays cheap (its lines get sparser instead). */
export const MAX_CELLS = 60_000

/** Values sampled on a square grid: sample (c, r) sits at (x + c·cell, y + r·cell). */
export interface Grid {
  x: number
  y: number
  cell: number
  cols: number
  rows: number
  values: Float64Array
}

/** `want`, or a coarser cell that keeps a grid over `area` under MAX_CELLS. */
export function cellSize(area: Rect, want: number): number {
  return Math.max(want, Math.sqrt((area.w * area.h) / MAX_CELLS))
}

/** The grid over `area` (its far edges included), with `f` sampled at every point. */
export function sampleGrid(area: Rect, cell: number, f: (x: number, y: number) => number): Grid {
  const cols = Math.ceil(area.w / cell) + 1
  const rows = Math.ceil(area.h / cell) + 1
  const values = new Float64Array(cols * rows)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) values[r * cols + c] = f(area.x + c * cell, area.y + r * cell)
  return { x: area.x, y: area.y, cell, cols, rows, values }
}

/** Two octaves of gradient noise of feature size `featureSize`, in about [-0.95, 0.95]: the fingerprint's whorls. */
export function whorlField(seed: number, featureSize: number): (x: number, y: number) => number {
  const noise = gradientNoise(seed)
  const freq = 1 / featureSize
  return (x, y) => noise(x * freq, y * freq) + 0.35 * noise(x * freq * 2.1 + 17, y * freq * 2.1 + 31)
}

/**
 * Path data for the contour lines of noise over `area`: lines about `spacing` apart,
 * on a noise of feature size `featureSize`.
 */
export function contourPath(area: Rect, spacing: number, featureSize: number, seed: number): string {
  if (area.w <= 0 || area.h <= 0 || spacing <= 0 || featureSize <= 0) return ''
  const field = whorlField(seed, featureSize)
  const freq = 1 / featureSize
  const cell = cellSize(area, spacing / 2)
  // on a coarse grid, lines closer than a cell would be drawn as chords: space them out instead
  const gap = Math.max(spacing, cell * 2)
  // the field changes by roughly 0.55 * freq per unit on average (measured), so this step puts lines about `gap` apart
  const step = gap * freq * 0.55
  return polylinePath(isolineSegments(sampleGrid(area, cell, (x, y) => field(x, y) / step)), gap * 0.012)
}

/** Coordinates rounded to a tenth: path data stays short. */
const fmt = (n: number) => (Math.round(n * 10) / 10).toString()

/**
 * Isoline pieces, one per cell crossing: `coords` holds ax ay bx by for each, `cells` the cell it crosses (by
 * its top-left sample) and `keys` a key for each end, naming the grid edge and level it lies on (the piece
 * across that edge, in the cell on its other side, has an end with the same key), or -1 for a cut end.
 */
export interface Segments {
  coords: number[]
  keys: number[]
  cells: number[]
  /** The grid's size, in samples. */
  cols: number
  rows: number
}

/** Levels told apart on one grid edge: an edge never crosses this many. */
const LEVEL_SLOTS = 64

/**
 * The pieces of the lines where the grid's values cross whole numbers (marching squares), in the cells `keep`
 * takes (by their top-left sample; the others' samples are never read), cut away where `clip` (sampled on the
 * same grid, read wherever `values` is) is negative.
 */
export function isolineSegments(grid: Grid, keep: (c: number, r: number) => boolean = () => true, clip?: Float64Array): Segments {
  const { x, y, cell, cols, rows, values } = grid
  const coords: number[] = []
  const keys: number[] = []
  const cells: number[] = []
  // the crossings of one level on a cell's edges: at most 4
  const px = new Float64Array(4)
  const py = new Float64Array(4)
  const pk = new Float64Array(4)
  const pc = new Float64Array(4)
  let n = 0
  // the crossing of `level` on the edge from sample ia (value a, at ax ay) to ib, if any; `down` tells an edge
  // running down from ia from one running across
  const edge = (level: number, slot: number, ia: number, ib: number, a: number, b: number, ax: number, ay: number, bx: number, by: number, down: number) => {
    if (a < level === b < level) return
    const t = (level - a) / (b - a)
    px[n] = ax + (bx - ax) * t
    py[n] = ay + (by - ay) * t
    pk[n] = (ia * 2 + down) * LEVEL_SLOTS + slot
    pc[n] = clip ? clip[ia]! + (clip[ib]! - clip[ia]!) * t : 0
    n++
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (!keep(c, r)) continue
      const i0 = r * cols + c // top left
      const i1 = i0 + 1 // top right
      const i2 = i0 + cols + 1 // bottom right
      const i3 = i0 + cols // bottom left
      const v0 = values[i0]!
      const v1 = values[i1]!
      const v2 = values[i2]!
      const v3 = values[i3]!
      const lo = Math.ceil(Math.min(v0, v1, v2, v3))
      const hi = Math.floor(Math.max(v0, v1, v2, v3))
      if (lo > hi) continue
      const x0 = x + c * cell
      const y0 = y + r * cell
      for (let level = lo; level <= hi; level++) {
        const slot = ((level % LEVEL_SLOTS) + LEVEL_SLOTS) % LEVEL_SLOTS
        // in order top, right, bottom, left
        n = 0
        edge(level, slot, i0, i1, v0, v1, x0, y0, x0 + cell, y0, 0)
        edge(level, slot, i1, i2, v1, v2, x0 + cell, y0, x0 + cell, y0 + cell, 1)
        edge(level, slot, i3, i2, v3, v2, x0, y0 + cell, x0 + cell, y0 + cell, 0)
        edge(level, slot, i0, i3, v0, v3, x0, y0, x0, y0 + cell, 1)
        // 2 crossings: one piece; 4 (a saddle): pair them in edge order
        for (let k = 0; k + 1 < n; k += 2) {
          const ca = pc[k]!
          const cb = pc[k + 1]!
          if (ca < 0 && cb < 0) continue
          if (ca < 0 || cb < 0) {
            // cut where the clip crosses zero: the cut end joins nothing
            const t = ca / (ca - cb)
            const cx = px[k]! + (px[k + 1]! - px[k]!) * t
            const cy = py[k]! + (py[k + 1]! - py[k]!) * t
            if (ca < 0) {
              coords.push(cx, cy, px[k + 1]!, py[k + 1]!)
              keys.push(-1, pk[k + 1]!)
            } else {
              coords.push(px[k]!, py[k]!, cx, cy)
              keys.push(pk[k]!, -1)
            }
          } else {
            coords.push(px[k]!, py[k]!, px[k + 1]!, py[k + 1]!)
            keys.push(pk[k]!, pk[k + 1]!)
          }
          cells.push(i0)
        }
      }
    }
  }
  return { coords, keys, cells, cols, rows }
}

/**
 * Path data for isoline pieces joined up into polylines, closed (`Z`) where they come back round, each with
 * the points dropped that lie within `tolerance` of the line through the others (Douglas–Peucker).
 */
export function polylinePath({ coords, keys, cells, cols, rows }: Segments, tolerance: number): string {
  const pieces = cells.length
  // a cell's pieces come one after another: where each cell's start
  const first = new Int32Array(cols * rows).fill(-1)
  for (let piece = pieces - 1; piece >= 0; piece--) first[cells[piece]!] = piece
  const used = new Uint8Array(pieces)
  // the free end that meets `end`: in the cell on the other side of the edge it lies on; or -1
  const across = (end: number) => {
    const key = keys[end]!
    if (key < 0) return -1
    const sample = Math.floor(key / LEVEL_SLOTS) >> 1
    const down = Math.floor(key / LEVEL_SLOTS) & 1
    // an edge across from a sample tops that sample's cell and bottoms the one above; one down from it is the
    // left of that sample's cell and the right of the one before
    const other = cells[end >> 1] === sample ? sample - (down ? 1 : cols) : sample
    if (other < 0) return -1
    for (let piece = first[other]!; piece >= 0 && piece < pieces && cells[piece] === other; piece++) {
      if (used[piece]) continue
      if (keys[piece * 2] === key) return piece * 2
      if (keys[piece * 2 + 1] === key) return piece * 2 + 1
    }
    return -1
  }
  // follow the pieces on from `end`, adding the far end of each to the points
  const follow = (end: number, xs: number[], ys: number[]) => {
    for (let next = across(end); next >= 0; next = across(end)) {
      used[next >> 1] = 1
      end = next ^ 1
      xs.push(coords[end * 2]!)
      ys.push(coords[end * 2 + 1]!)
    }
    return end
  }
  const parts: string[] = []
  for (let piece = 0; piece < pieces; piece++) {
    if (used[piece]) continue
    used[piece] = 1
    const backX = [coords[piece * 4]!]
    const backY = [coords[piece * 4 + 1]!]
    const xs = [coords[piece * 4 + 2]!]
    const ys = [coords[piece * 4 + 3]!]
    const last = follow(piece * 2 + 1, xs, ys)
    const closed = keys[piece * 2]! >= 0 && keys[last] === keys[piece * 2]
    if (closed) {
      // back where it started: the last point is the first one again
      xs.pop()
      ys.pop()
    } else {
      follow(piece * 2, backX, backY)
    }
    backX.reverse()
    backY.reverse()
    const allX = backX.concat(xs)
    const allY = backY.concat(ys)
    const kept = simplify(allX, allY, tolerance)
    let d = `M${fmt(allX[0]!)} ${fmt(allY[0]!)}L`
    let sep = ''
    for (let i = 1; i < allX.length; i++) {
      if (!kept[i]) continue
      d += `${sep}${fmt(allX[i]!)} ${fmt(allY[i]!)}`
      sep = ' '
    }
    parts.push(closed ? `${d}Z` : d)
  }
  return parts.join('')
}

/** Which points of a polyline to keep, so that none dropped lies further than `tolerance` from the result. */
function simplify(xs: number[], ys: number[], tolerance: number): Uint8Array {
  const n = xs.length
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const limit = tolerance * tolerance
  const stack = [0, n - 1]
  while (stack.length > 0) {
    const j = stack.pop()!
    const i = stack.pop()!
    const dx = xs[j]! - xs[i]!
    const dy = ys[j]! - ys[i]!
    const length2 = dx * dx + dy * dy
    let worst = -1
    let worstDistance = limit
    for (let k = i + 1; k < j; k++) {
      const t = length2 > 0 ? Math.min(1, Math.max(0, ((xs[k]! - xs[i]!) * dx + (ys[k]! - ys[i]!) * dy) / length2)) : 0
      const ex = xs[i]! + t * dx - xs[k]!
      const ey = ys[i]! + t * dy - ys[k]!
      const distance = ex * ex + ey * ey
      if (distance > worstDistance) {
        worst = k
        worstDistance = distance
      }
    }
    if (worst >= 0) {
      keep[worst] = 1
      stack.push(i, worst, worst, j)
    }
  }
  return keep
}
