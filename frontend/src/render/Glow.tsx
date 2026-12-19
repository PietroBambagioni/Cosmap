import { useMemo, type ReactNode } from 'react'
import { glowLayers, type GlowSpec } from '../model/glow'

interface Props extends GlowSpec {
  /** The source, in the glow's color, grown by `spread` (shrunk when less than 0). */
  draw: (spread: number) => ReactNode
}

function useLayers({ sigma, opacity, thickness, inner }: GlowSpec) {
  return useMemo(() => glowLayers({ sigma, opacity, thickness, inner }), [sigma, opacity, thickness, inner])
}

/** A glow as a stack of faint, growing copies of its source (see model/glow). It is never what a click hits. */
export function Glow({ draw, ...spec }: Props) {
  const layers = useLayers(spec)
  return (
    <g className="glow" pointerEvents="none">
      {/* a group's opacity, not its shapes': where they overlap, as two lines of a ring do, the layer stays even */}
      {layers.map((layer, i) => (
        <g key={i} opacity={layer.opacity}>
          {draw(layer.spread)}
        </g>
      ))}
    </g>
  )
}

interface StrokeProps extends Omit<GlowSpec, 'thickness'> {
  d: string
  /** The width of the stroke that glows. */
  width: number
  color: string
}

/**
 * The glow of a single stroke: each layer is the path itself, wider, at its own stroke opacity. A stroke never
 * overlaps itself, so it needs no group to blend in, and a map's many glowing links draw half the elements.
 */
export function StrokeGlow({ d, width, color, ...spec }: StrokeProps) {
  const layers = useLayers({ ...spec, thickness: width })
  return (
    <g className="glow" pointerEvents="none" fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      {layers.map((layer, i) => (
        <path key={i} d={d} strokeWidth={width + 2 * layer.spread} strokeOpacity={layer.opacity} />
      ))}
    </g>
  )
}
