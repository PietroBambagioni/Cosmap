import { describe, expect, it } from 'vitest'
import { colorOf, iconPathData, localStrokeWidth, newDrawnPart, newIconPart, partScale, partTransform, SHAPES } from './emblem'

const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$/

describe('emblem parts', () => {
  it('reads the path of an Iconify body', () => {
    expect(iconPathData('<path fill="currentColor" d="M0 0L10 10z"/>')).toBe('M0 0L10 10z')
    expect(iconPathData('<g><path d="M0 0"/></g>')).toBeNull()
    expect(iconPathData('<circle r="3"/>')).toBeNull()
  })

  it('maps the icon box onto `size` around (x, y)', () => {
    const part = { ...newIconPart('oak', 'M0 0'), x: 0.2, y: -0.1, size: 1, rotation: 30 }
    expect(partScale(part)).toBeCloseTo(1 / 512)
    expect(partTransform(part)).toBe(`translate(0.2 -0.1) rotate(30) scale(${1 / 512}) translate(-256 -256)`)
    // 4 hundredths of the radius, whatever the part's scale
    expect(localStrokeWidth({ ...part, strokeWidth: 4 }) * partScale(part)).toBeCloseTo(0.04)
  })

  it('places a drawn path where it was drawn', () => {
    const part = newDrawnPart(
      [
        { x: -0.5, y: 0, handleIn: null, handleOut: null },
        { x: 0.5, y: 0, handleIn: null, handleOut: null },
      ],
      false,
    )!
    expect(part).toMatchObject({ x: 0, y: 0, size: 1, rotation: 0, fill: null, stroke: 'tint' })
    expect(part.box.h).toBeGreaterThan(0)
    expect(partTransform(part)).toBe('translate(0 0) rotate(0) scale(1) translate(0 0)')
    expect(newDrawnPart([{ x: 0, y: 0, handleIn: null, handleOut: null }], false)).toBeNull()
  })

  it('shapes are valid path data', () => {
    for (const d of Object.values(SHAPES)) expect(d).toMatch(PATH_DATA)
  })

  it('resolves tint', () => {
    expect(colorOf('tint', '#abcdef')).toBe('#abcdef')
    expect(colorOf('#112233', '#abcdef')).toBe('#112233')
    expect(colorOf(null, '#abcdef')).toBe('none')
  })
})

describe('partAt', () => {
  it('finds the topmost part whose rotated box holds the point', async () => {
    const { partAt, newShapePart } = await import('./emblem')
    const below = { ...newShapePart('circle'), size: 1 }
    const above = { ...newShapePart('diamond'), size: 0.4, x: 0.3, rotation: 45 }
    expect(partAt([below, above], { x: 0.3, y: 0 })?.id).toBe(above.id)
    // inside the unrotated square's corner but outside the rotated one
    expect(partAt([above], { x: 0.3 + 0.19, y: 0.19 })).toBeUndefined()
    expect(partAt([below, above], { x: -0.4, y: 0.4 })?.id).toBe(below.id)
    expect(partAt([below], { x: 0.6, y: 0 })).toBeUndefined()
  })
})
