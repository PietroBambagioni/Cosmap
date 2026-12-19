import type { Fill, GradientStop } from '../model/types'

/**
 * Stops in offset order. SVG raises a stop whose offset is below an earlier stop's to that offset,
 * so a stop listed after one at 1 would stay at 1 whatever its own offset. The sort is stable: stops
 * sharing an offset keep their order, and with it the hard edge between them.
 */
function byOffset(stops: readonly GradientStop[]): GradientStop[] {
  return [...stops].sort((a, b) => a.offset - b.offset)
}

/** Gradient definition for a fill; null when the fill needs none. */
export function PaintDef({ id, fill }: { id: string; fill: Fill }) {
  switch (fill.type) {
    case 'linear': {
      const rad = (fill.angle * Math.PI) / 180
      const dx = Math.cos(rad) / 2
      const dy = Math.sin(rad) / 2
      return (
        <linearGradient id={id} x1={0.5 - dx} y1={0.5 - dy} x2={0.5 + dx} y2={0.5 + dy}>
          {byOffset(fill.stops).map((s, i) => (
            <stop key={i} offset={s.offset} stopColor={s.color} />
          ))}
        </linearGradient>
      )
    }
    case 'radial':
      // the last stop lands on the far edge of the shape's inscribed ellipse, wherever the light sits:
      // 0.75 for a sphere lit from (0.35, 0.3); 0.5 for a centred background, so it meets its edge color
      return (
        <radialGradient id={id} cx={fill.cx} cy={fill.cy} fx={fill.cx} fy={fill.cy} r={0.5 + Math.hypot(fill.cx - 0.5, fill.cy - 0.5)}>
          {byOffset(fill.stops).map((s, i) => (
            <stop key={i} offset={s.offset} stopColor={s.color} />
          ))}
        </radialGradient>
      )
    case 'solid':
    case 'texture':
      return null
  }
}

/** The value for a `fill` or `stroke` attribute. */
export function paintRef(id: string, fill: Fill): string {
  switch (fill.type) {
    case 'solid':
      return fill.color
    case 'texture':
      return fill.base
    case 'linear':
    case 'radial':
      return `url(#${id})`
  }
}

/** A representative flat color, e.g. for a swatch. */
export function fillColor(fill: Fill): string {
  switch (fill.type) {
    case 'solid':
      return fill.color
    case 'texture':
      return fill.base
    case 'linear':
    case 'radial':
      return fill.stops[0]?.color ?? '#000000'
  }
}

/** The color a fill has at its outer edge: what surrounds a background drawn with it. */
export function edgeColor(fill: Fill): string {
  switch (fill.type) {
    case 'solid':
      return fill.color
    case 'texture':
      return fill.base
    case 'linear':
      return byOffset(fill.stops)[0]?.color ?? '#000000'
    case 'radial':
      return byOffset(fill.stops).at(-1)?.color ?? '#000000'
  }
}
