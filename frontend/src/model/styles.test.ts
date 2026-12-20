import { describe, expect, it } from 'vitest'
import { newOrnament } from './factory'
import { EMPTY_LINK_LOOK, hasMotion, linkMarkers, resolveLinkLook, resolveTextLook, resolveWorldLook } from './styles'
import { group, link, testDoc, world } from './testDoc'

describe('linkMarkers', () => {
  const look = resolveLinkLook(testDoc(), null, { ...testDoc().defaults.link, startMarker: 'none', endMarker: 'diamond' })

  it('draws the start marker of the look on a one-way link', () => {
    expect(linkMarkers(look, 'forward')).toEqual({ start: 'none', end: 'diamond' })
  })

  it('repeats the end marker at the start of a two-way link without a start marker', () => {
    expect(linkMarkers(look, 'both')).toEqual({ start: 'diamond', end: 'diamond' })
  })

  it('keeps a start marker the look sets', () => {
    expect(linkMarkers({ ...look, startMarker: 'dot' }, 'both')).toEqual({ start: 'dot', end: 'diamond' })
  })
})

describe('resolveWorldLook', () => {
  const doc = testDoc()
  doc.styles.world = [
    { id: 'red', name: 'Red', look: { fill: { type: 'solid', color: '#ff0000' }, border: null, glow: null, accent: '#ff8888', pulse: null } },
    { id: 'blue', name: 'Blue', look: { fill: { type: 'solid', color: '#0000ff' }, border: null, glow: null, accent: null, pulse: null } },
  ]

  it('gives a world with no style, in no group, the first style over the project defaults', () => {
    expect(resolveWorldLook(doc, world('w', 0, 0), undefined)).toEqual({ ...doc.defaults.world, fill: { type: 'solid', color: '#ff0000' }, accent: '#ff8888' })
    // so does a group with no style
    expect(resolveWorldLook(doc, world('w', 0, 0, { groupId: 'g' }), group('g')).fill).toEqual({ type: 'solid', color: '#ff0000' })
  })

  it('uses the project defaults as they are only where there is no style at all', () => {
    expect(resolveWorldLook({ ...doc, styles: { ...doc.styles, world: [] } }, world('w', 0, 0), undefined)).toEqual(doc.defaults.world)
  })

  it('applies overrides > world style > group style > defaults', () => {
    const g = group('g', { worldStyleId: 'red' })
    const inGroup = world('w', 0, 0, { groupId: 'g' })
    expect(resolveWorldLook(doc, inGroup, g).fill).toEqual({ type: 'solid', color: '#ff0000' })

    const styled = { ...inGroup, styleId: 'blue' }
    const look = resolveWorldLook(doc, styled, g)
    expect(look.fill).toEqual({ type: 'solid', color: '#0000ff' })
    expect(look.accent).toBe('#ff8888') // blue leaves accent to the group style

    const overridden = { ...styled, overrides: { ...styled.overrides, fill: { type: 'solid' as const, color: '#00ff00' } } }
    expect(resolveWorldLook(doc, overridden, g).fill).toEqual({ type: 'solid', color: '#00ff00' })
  })

  it('treats an unknown style id as none', () => {
    expect(resolveWorldLook(doc, world('w', 0, 0, { styleId: 'gone' }), undefined)).toEqual(resolveWorldLook(doc, world('w', 0, 0), undefined))
  })
})

describe('resolveTextLook', () => {
  it('merges a text style over the defaults', () => {
    const doc = testDoc()
    doc.styles.text = [
      {
        id: 'big',
        name: 'Big',
        look: { fontFamily: null, fontSize: 40, fontWeight: null, italic: true, letterSpacing: null, uppercase: null, color: null, outline: null },
      },
    ]
    const look = resolveTextLook(doc, 'big')
    expect(look.fontSize).toBe(40)
    expect(look.italic).toBe(true)
    expect(look.fontFamily).toBe('Cinzel')
    // the only, and so first, style is also what a text with none gets
    expect(resolveTextLook(doc, null)).toEqual(look)
  })
})

describe('resolveLinkLook', () => {
  it('gives a link with no style, or an unknown one, the first style', () => {
    const doc = testDoc()
    doc.styles.link = [
      { id: 'path', name: 'Path', look: { ...EMPTY_LINK_LOOK, dash: [0, 6] } },
      { id: 'river', name: 'River', look: { ...EMPTY_LINK_LOOK, width: 5 } },
    ]
    expect(resolveLinkLook(doc, null, EMPTY_LINK_LOOK)).toEqual({ ...doc.defaults.link, dash: [0, 6] })
    expect(resolveLinkLook(doc, 'gone', EMPTY_LINK_LOOK).dash).toEqual([0, 6])
    // a style of its own builds on the defaults, not on the first style
    expect(resolveLinkLook(doc, 'river', EMPTY_LINK_LOOK)).toEqual({ ...doc.defaults.link, width: 5 })
  })
})

describe('hasMotion', () => {
  it('finds a link that flows, a glow that breathes or an ornament that turns', () => {
    const doc = testDoc()
    doc.maps[0]!.elements.push(world('a', 0, 0), world('b', 100, 0), link('ab', ['root', 'a'], ['root', 'b']))
    expect(hasMotion(doc)).toBe(false)
    doc.styles.link = [{ id: 'river', name: 'River', look: { ...EMPTY_LINK_LOOK, flow: 30 } }]
    expect(hasMotion(doc)).toBe(true)
    doc.styles.link = []

    // a pulse shows only in a glow
    doc.defaults.world.pulse = 3
    expect(hasMotion(doc)).toBe(false)
    doc.defaults.world.glow = { color: '#ffffff', radius: 10, opacity: 0.5 }
    expect(hasMotion(doc)).toBe(true)
    doc.defaults.world.pulse = 0

    doc.maps[0]!.elements.push({ ...newOrnament('fg', { x: 0, y: 0 }, 50), spin: -4 })
    expect(hasMotion(doc)).toBe(true)
  })
})
