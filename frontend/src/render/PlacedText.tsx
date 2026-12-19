import type { ResolvedTextLook } from '../model/styles'
import type { TextLabel } from '../model/types'
import { displayText, textStyle } from './text'

interface Props {
  text: string
  look: ResolvedTextLook
  placement: TextLabel['placement']
}

/** Text at a point (with rotation). Text along paths and links is drawn by PathText. */
export function PlacedText({ text, look, placement }: Props) {
  if (placement.type !== 'point') return null
  const { x, y, rotation } = placement
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="middle"
      transform={rotation ? `rotate(${rotation} ${x} ${y})` : undefined}
      style={textStyle(look)}
    >
      {displayText(text, look)}
    </text>
  )
}
