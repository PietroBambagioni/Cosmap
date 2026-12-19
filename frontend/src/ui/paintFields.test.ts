import { describe, expect, it } from 'vitest'
import { addStop, convertFill } from './paintFields'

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

describe('addStop', () => {
  it('puts the new stop halfway across the widest gap, in the color the gradient has there', () => {
    expect(
      addStop([
        { offset: 0, color: '#000000' },
        { offset: 1, color: '#ffffff' },
      ]),
    ).toEqual([
      { offset: 0, color: '#000000' },
      { offset: 0.5, color: '#808080' },
      { offset: 1, color: '#ffffff' },
    ])
    expect(
      addStop([
        { offset: 0, color: '#000000' },
        { offset: 0.2, color: '#ff0000' },
        { offset: 1, color: '#0000ff' },
      ]),
    ).toEqual([
      { offset: 0, color: '#000000' },
      { offset: 0.2, color: '#ff0000' },
      { offset: 0.6, color: '#800080' },
      { offset: 1, color: '#0000ff' },
    ])
  })

  it('returns the stops in offset order, keeping the order of stops that share an offset', () => {
    const stops = addStop([
      { offset: 1, color: '#ffffff' },
      { offset: 0, color: '#000000' },
      { offset: 1, color: '#ff0000' },
    ])
    expect(stops.map((s) => s.offset)).toEqual([0, 0.5, 1, 1])
    expect(stops.map((s) => s.color)).toEqual(['#000000', '#808080', '#ffffff', '#ff0000'])
  })

  it('mixes the alpha too, and adds one only when a neighbour has it', () => {
    expect(
      addStop([
        { offset: 0, color: '#000000' },
        { offset: 1, color: '#ffffff00' },
      ])[1]!.color,
    ).toBe('#80808080')
  })
})
