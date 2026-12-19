import { describe, expect, it } from 'vitest'
import { bytesToBase64, exportArea, isLatinFace, MAX_SIDE, pngSize, primaryFamily, rangeIncludes } from './pngMath'

describe('png export math', () => {
  it('scales, and caps the longest side', () => {
    expect(pngSize({ x: 0, y: 0, w: 1000, h: 500 }, 2)).toEqual({ width: 2000, height: 1000, scale: 2, capped: false })
    const big = pngSize({ x: 0, y: 0, w: 10000, h: 2500 }, 4)
    expect(big).toMatchObject({ width: MAX_SIDE, height: 4096, capped: true })
  })

  it('adds a margin, or gives an empty map a sheet', () => {
    expect(exportArea({ x: 0, y: 0, w: 100, h: 100 })).toEqual({ x: -40, y: -40, w: 180, h: 180 })
    expect(exportArea({ x: 0, y: 0, w: 2000, h: 1000 })).toEqual({ x: -100, y: -100, w: 2200, h: 1200 })
    expect(exportArea(null).w).toBeGreaterThan(0)
  })

  it('reads the first font family', () => {
    expect(primaryFamily("'Cormorant Garamond', serif")).toBe('Cormorant Garamond')
    expect(primaryFamily('"Cinzel"')).toBe('Cinzel')
  })

  it('reads unicode ranges', () => {
    const latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC'
    const latinExt = 'U+0100-02BA, U+02BD-02C5, U+1E00-1EFF'
    const cyrillic = 'U+0301, U+0400-045F, U+0490-0491'
    expect(rangeIncludes(latin, 0x41)).toBe(true)
    expect(rangeIncludes('U+00??', 0xff)).toBe(true)
    expect([latin, latinExt, cyrillic, ''].map(isLatinFace)).toEqual([true, true, false, true])
  })

  it('encodes bytes as base64, in chunks', () => {
    expect(bytesToBase64(new TextEncoder().encode('hello'))).toBe('aGVsbG8=')
    const big = new Uint8Array(100_000).fill(65)
    expect(atob(bytesToBase64(big)).length).toBe(100_000)
  })
})
