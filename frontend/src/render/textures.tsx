import { useMemo, type ReactNode } from 'react'
import { contourPath, mulberry32 } from '../model/contours'
import type { Rect } from '../model/geometry'
import { hatchBand, seaPattern, stipplePattern } from '../model/shore'
import type { Point, TextureFill } from '../model/types'

function rgb(hex: string): [number, number, number] {
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255
  return [n(1), n(3), n(5)]
}

/** Color matrix giving the ink color everywhere, with alpha = a * noise.R + b. */
function inkMatrix(ink: string, a: number, b: number): string {
  const [r, g, bl] = rgb(ink)
  return `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${bl}  ${a} 0 0 0 ${b}`
}

interface Props {
  id: string
  fill: TextureFill
  /** The area the texture must cover, in user space. */
  area: Rect
  /** The shape's edge as a polygon in user space, for the textures that follow it. */
  outline: readonly Point[]
  /** Draw the shape again with this paint and filter: the texture layer over the base color. */
  children: (paint: string, filter: string | undefined) => ReactNode
}

/** The ink layer of a procedural texture, drawn over the shape's base color. */
export function TextureLayer({ id, fill, area, outline, children }: Props) {
  switch (fill.preset) {
    case 'stars':
      return <Stars id={id} fill={fill}>{children}</Stars>
    case 'fingerprint':
      return <Fingerprint id={id} fill={fill} area={area}>{children}</Fingerprint>
    case 'noise':
    case 'parchment':
      return <Clouds id={id} fill={fill} area={area}>{children}</Clouds>
    case 'sea':
      return <Sea fill={fill} outline={outline} />
    case 'waves':
      return <Waves id={id} fill={fill}>{children}</Waves>
    case 'hatch':
      return <Hatch id={id} fill={fill} outline={outline}>{children}</Hatch>
    case 'stipple':
      return <Stipple id={id} fill={fill} outline={outline}>{children}</Stipple>
  }
}

function Stars({ id, fill, children }: Omit<Props, 'area' | 'outline'>) {
  const tile = 240 * fill.scale
  const random = mulberry32(fill.seed)
  const stars = Array.from({ length: 70 }, () => ({
    x: random() * tile,
    y: random() * tile,
    r: (0.35 + random() ** 4 * 2.4) * Math.sqrt(fill.scale),
  }))
  return (
    <>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={tile} height={tile}>
          {stars.map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={fill.ink} />
          ))}
        </pattern>
      </defs>
      <g opacity={fill.opacity}>{children(`url(#${id})`, undefined)}</g>
    </>
  )
}

/** Contour lines of smooth noise, clipped to the shape: the whorls of the astral sea. */
function Fingerprint({ id, fill, area, children }: Omit<Props, 'outline'>) {
  const { scale, seed, ink } = fill
  const spacing = 10 * scale
  const { x, y, w, h } = area
  const d = useMemo(() => contourPath({ x, y, w, h }, spacing, 260 * scale, seed), [x, y, w, h, spacing, scale, seed])
  return (
    <>
      <defs>
        <clipPath id={`${id}-clip`}>{children('#000', undefined)}</clipPath>
      </defs>
      <path d={d} clipPath={`url(#${id}-clip)`} fill="none" stroke={ink} strokeWidth={spacing * 0.28} strokeLinecap="round" opacity={fill.opacity} />
    </>
  )
}

/** Soft fractal noise in the ink color: mottling (noise) or large stains (parchment). */
function Clouds({ id, fill, area, children }: Omit<Props, 'outline'>) {
  const { scale, seed, ink } = fill
  const parchment = fill.preset === 'parchment'
  const margin = 4
  return (
    <>
      <defs>
        <filter
          id={id}
          filterUnits="userSpaceOnUse"
          x={area.x - margin}
          y={area.y - margin}
          width={area.w + 2 * margin}
          height={area.h + 2 * margin}
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence type="fractalNoise" baseFrequency={(parchment ? 0.004 : 0.012) / scale} numOctaves={parchment ? 5 : 4} seed={seed} />
          <feColorMatrix type="matrix" values={parchment ? inkMatrix(ink, 1.4, -0.45) : inkMatrix(ink, 1.8, -0.6)} />
          <feComposite in2="SourceAlpha" operator="in" />
        </filter>
      </defs>
      <g opacity={fill.opacity}>{children(ink, `url(#${id})`)}</g>
    </>
  )
}

/**
 * The astral sea: its own base color, filling a frayed coast (the shape's base is left clear, see FilledShape),
 * and bands of wavy lines meeting in crests, with specks scattered over them.
 */
function Sea({ fill, outline }: Pick<Props, 'fill' | 'outline'>) {
  const { scale, seed, ink, base, opacity } = fill
  const sea = useMemo(() => seaPattern(outline, scale, seed), [outline, scale, seed])
  if (!sea) return null
  const { gap } = sea
  return (
    <>
      <path d={sea.coast} fill={base} fillRule="evenodd" />
      <path d={sea.lines} fill="none" stroke={ink} strokeWidth={gap * 0.3} strokeLinecap="round" strokeLinejoin="round" opacity={opacity} />
      {/* a ring of the base color lifts each speck off the lines under it */}
      <path d={sea.dots} fill={ink} stroke={base} strokeWidth={gap * 0.2} paintOrder="stroke" opacity={opacity} />
    </>
  )
}

/** Rows of the seigaiha that reach into one tile of height r, top to bottom: each hides the lower half of the one above. */
const WAVE_ROWS = [-1, 0, 1, 2, 3]

/** Overlapping scales of concentric arcs (seigaiha), a calm and regular sea. */
function Waves({ id, fill, children }: Omit<Props, 'area' | 'outline'>) {
  const r = 20 * fill.scale
  return (
    <>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={2 * r} height={r}>
          {WAVE_ROWS.flatMap((row) =>
            [-1, 0, 1].map((i) => {
              const cx = (Math.abs(row % 2) === 1 ? r : 0) + i * 2 * r
              const cy = (row * r) / 2
              return (
                <g key={`${row} ${i}`}>
                  <circle cx={cx} cy={cy} r={r} fill={fill.base} stroke={fill.ink} strokeWidth={r * 0.08} />
                  {[0.75, 0.5, 0.25].map((k) => (
                    <circle key={k} cx={cx} cy={cy} r={r * k} fill="none" stroke={fill.ink} strokeWidth={r * 0.08} />
                  ))}
                </g>
              )
            }),
          )}
        </pattern>
      </defs>
      <g opacity={fill.opacity}>{children(`url(#${id})`, undefined)}</g>
    </>
  )
}

/**
 * Engraved diagonal hatching, crossed by a second set that darkens a band along the edge: the shape filled
 * with each pattern, the second clipped to the band. Each pattern's ink carries the opacity, so no layer is
 * needed to fade them, and where they cross the ink is darker, as engraved.
 */
function Hatch({ id, fill, outline, children }: Omit<Props, 'area'>) {
  const { scale, seed, ink, opacity } = fill
  const gap = 6 * scale
  const band = useMemo(() => hatchBand(outline, scale, seed), [outline, scale, seed])
  if (!band) return null
  const { x, y, w, h } = band.bounds
  const lines = (name: string, angle: number) => (
    <pattern id={`${id}-${name}`} patternUnits="userSpaceOnUse" width={gap} height={gap} patternTransform={`rotate(${angle})`}>
      <path d={`M0 ${gap / 2}H${gap}`} stroke={ink} strokeWidth={gap * 0.2} strokeOpacity={opacity} />
    </pattern>
  )
  return (
    <>
      <defs>
        {lines('lines', -40)}
        {lines('cross', 40)}
        {/* everything but the shape's middle */}
        <clipPath id={`${id}-band`}>
          <path d={`M${x} ${y}h${w}v${h}h${-w}Z${band.middle}`} clipRule="evenodd" />
        </clipPath>
      </defs>
      {children(`url(#${id}-lines)`, undefined)}
      <g clipPath={`url(#${id}-band)`}>{children(`url(#${id}-cross)`, undefined)}</g>
    </>
  )
}

/** Dots, dense along the inside of the edge and thinning towards the middle. */
function Stipple({ id, fill, outline, children }: Omit<Props, 'area'>) {
  const { scale, seed } = fill
  const stipple = useMemo(() => stipplePattern(outline, scale, seed), [outline, scale, seed])
  if (!stipple) return null
  return (
    <>
      <defs>
        <clipPath id={`${id}-clip`}>{children('#000', undefined)}</clipPath>
      </defs>
      <path d={stipple.dots} clipPath={`url(#${id}-clip)`} fill={fill.ink} opacity={fill.opacity} />
    </>
  )
}
