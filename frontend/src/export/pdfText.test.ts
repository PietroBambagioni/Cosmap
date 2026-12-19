import { describe, expect, it } from 'vitest'
import { fallbackSpans, wrap, type Line } from './pdfText'

const regular = { name: 'regular' }
const bold = { name: 'bold' }
/** Every character is 1 point wide, 2 in bold. */
const measure = (text: string, face: object) => [...text].length * (face === bold ? 2 : 1)
const texts = (lines: Line<object>[]) => lines.map((l) => l.pieces.map((p) => p.text).join(''))

describe('wrap', () => {
  it('breaks between words, never leaving a space at either end of a line', () => {
    const lines = wrap([{ text: 'the river   of choir runs', face: regular }], 10, measure)
    expect(texts(lines)).toEqual(['the river', 'of choir', 'runs'])
    expect(lines.map((l) => l.width)).toEqual([9, 8, 4])
  })

  it('places pieces of different faces one after another, measuring each in its face', () => {
    const [line] = wrap(
      [
        { text: 'a ', face: regular },
        { text: 'bold', face: bold },
        { text: ' end', face: regular },
      ],
      100,
      measure,
    )
    expect(line!.pieces).toEqual([
      { text: 'a ', face: regular, x: 0, width: 2 },
      { text: 'bold', face: bold, x: 2, width: 8 },
      { text: ' end', face: regular, x: 10, width: 4 },
    ])
    expect(line!.width).toBe(14)
  })

  it('keeps a word that changes face within it together', () => {
    expect(texts(wrap([{ text: 'aaaa bb', face: regular }, { text: 'cc', face: bold }], 7, measure))).toEqual(['aaaa', 'bbcc'])
  })

  it('breaks a word wider than a line between its letters', () => {
    expect(texts(wrap([{ text: 'ab abcdefghij', face: regular }], 4, measure))).toEqual(['ab', 'abcd', 'efgh', 'ij'])
  })

  it('breaks lines at newlines, keeping empty ones, and gives one empty line for no text', () => {
    expect(texts(wrap([{ text: 'one\n\ntwo', face: regular }], 100, measure))).toEqual(['one', '', 'two'])
    expect(texts(wrap([], 100, measure))).toEqual([''])
  })
})

describe('fallbackSpans', () => {
  const latin = { has: (cp: number) => cp < 0x100 }
  const extended = { has: (cp: number) => cp >= 0x100 && cp < 0x250 }

  it('draws each character with the first font that has it', () => {
    expect(fallbackSpans('Tōkai à', [latin, extended])).toEqual([
      { text: 'T', font: 0 },
      { text: 'ō', font: 1 },
      { text: 'kai à', font: 0 },
    ])
  })

  it('writes "?" in the first font for a character no font has', () => {
    expect(fallbackSpans('a→b', [latin, extended])).toEqual([{ text: 'a?b', font: 0 }])
  })
})
