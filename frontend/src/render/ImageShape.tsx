import { memo } from 'react'
import type { MapImage } from '../model/types'

/** An imported SVG in its box. Drawn as an image: the browser runs none of its scripts and fetches nothing. */
export const ImageShape = memo(function ImageShape({ image }: { image: MapImage }) {
  const { center, width, height, rotation } = image
  return (
    <g data-id={image.id} className="el el-image">
      <image
        href={image.href}
        x={center.x - width / 2}
        y={center.y - height / 2}
        width={width}
        height={height}
        opacity={image.opacity}
        transform={rotation ? `rotate(${rotation} ${center.x} ${center.y})` : undefined}
      />
    </g>
  )
})
