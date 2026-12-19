import { describe, expect, it } from 'vitest'
import { convertFill } from './paintFields'

describe('convertFill', () => {
  it('gives a solid fill a second color when it becomes one that needs two, so the change shows', () => {
    for (const [color, second] of [
      ['#18201f', '#656a6a'],
      ['#f0e6c8', '#a09985'],
      ['#336699cc', '#7799bbcc'],
    ] as const) {
      const solid = { type: 'solid', color } as const
      expect(convertFill(solid, 'linear')).toMatchObject({ stops: [{ color }, { color: second }] })
      expect(convertFill(solid, 'radial')).toMatchObject({ stops: [{ color }, { color: second }] })
      expect(convertFill(solid, 'texture')).toMatchObject({ base: color, ink: second })
      expect(convertFill(convertFill(solid, 'texture'), 'solid')).toEqual(solid)
    }
  })
})
