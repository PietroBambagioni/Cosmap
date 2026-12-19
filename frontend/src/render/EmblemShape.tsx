import { colorOf, localStrokeWidth, partTransform } from '../model/emblem'
import type { Emblem } from '../model/types'

/** Emblem parts in unit-circle coordinates; the caller places and clips the unit circle. */
export function EmblemParts({ emblem, tint }: { emblem: Emblem; tint: string }) {
  return (
    <>
      {emblem.parts.map((part) => (
        <path
          key={part.id}
          data-part={part.id}
          d={part.d}
          transform={partTransform(part)}
          fill={colorOf(part.fill, tint)}
          stroke={colorOf(part.stroke, tint)}
          strokeWidth={part.stroke ? localStrokeWidth(part) : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </>
  )
}
