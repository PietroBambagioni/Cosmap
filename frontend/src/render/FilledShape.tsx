import type { ReactNode } from 'react'
import type { Rect } from '../model/geometry'
import type { Fill, Point } from '../model/types'
import { PaintDef, paintRef } from './paint'
import { TextureLayer } from './textures'

interface Props {
  /** Unique def id prefix for this shape's fill. */
  id: string
  fill: Fill
  area: Rect
  /** The shape's edge as a polygon in user space, for the textures that follow it. */
  outline: readonly Point[]
  /** Renders the shape with the given fill paint and optional filter. */
  shape: (paint: string, filter?: string) => ReactNode
}

/** A shape filled with any fill: base paint, plus the texture's ink layer when textured. */
export function FilledShape({ id, fill, area, outline, shape }: Props) {
  // the sea fills its own frayed coast with the base color: the shape stays, clear, to be clicked on
  const ownBase = fill.type === 'texture' && fill.preset === 'sea'
  return (
    <>
      <defs>
        <PaintDef id={id} fill={fill} />
      </defs>
      {shape(ownBase ? 'transparent' : paintRef(id, fill))}
      {fill.type === 'texture' && (
        <TextureLayer id={`${id}-tex`} fill={fill} area={area} outline={outline}>
          {(paint, filter) => shape(paint, filter)}
        </TextureLayer>
      )}
    </>
  )
}
