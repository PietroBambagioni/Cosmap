/**
 * Text layout for PDF pages, independent of the PDF library: line wrapping over runs of mixed faces, and the choice of
 * font for each character when a face is split over several font files (the Latin and Latin Extended subsets).
 */

export interface StyledText<F> {
  text: string
  face: F
}

/** Text in one face, placed `x` points from the start of its line. */
export interface Piece<F> extends StyledText<F> {
  x: number
  width: number
}

export interface Line<F> {
  pieces: Piece<F>[]
  width: number
}

type Token<F> = { kind: 'word'; parts: StyledText<F>[] } | { kind: 'space'; face: F } | { kind: 'break' }

function tokens<F>(runs: readonly StyledText<F>[]): Token<F>[] {
  const out: Token<F>[] = []
  for (const run of runs) {
    for (const ch of run.text) {
      const last = out.at(-1)
      if (ch === '\n') out.push({ kind: 'break' })
      else if (/\s/.test(ch)) {
        if (last?.kind !== 'space') out.push({ kind: 'space', face: run.face })
      } else if (last?.kind === 'word') {
        const part = last.parts.at(-1)!
        if (part.face === run.face) part.text += ch
        else last.parts.push({ text: ch, face: run.face })
      } else out.push({ kind: 'word', parts: [{ text: ch, face: run.face }] })
    }
  }
  return out
}

/**
 * Lines of at most `maxWidth` points, broken between words (and within a word only when it is wider than a line).
 * "\n" breaks a line. Faces are compared by identity: pass the same object for the same face.
 */
export function wrap<F>(runs: readonly StyledText<F>[], maxWidth: number, measure: (text: string, face: F) => number): Line<F>[] {
  const lines: Line<F>[] = []
  let line: Line<F> = { pieces: [], width: 0 }
  let space: F | null = null
  const add = (text: string, face: F) => {
    const width = measure(text, face)
    const last = line.pieces.at(-1)
    if (last && last.face === face) {
      last.text += text
      last.width = measure(last.text, face)
      line.width = last.x + last.width
    } else {
      line.pieces.push({ text, face, x: line.width, width })
      line.width += width
    }
  }
  const newLine = () => {
    lines.push(line)
    line = { pieces: [], width: 0 }
    space = null
  }
  for (const token of tokens(runs)) {
    if (token.kind === 'break') newLine()
    else if (token.kind === 'space') space = line.pieces.length > 0 ? token.face : null
    else {
      const width = token.parts.reduce((sum, p) => sum + measure(p.text, p.face), 0)
      const gap = space !== null ? measure(' ', space) : 0
      if (line.pieces.length > 0 && line.width + gap + width > maxWidth) newLine()
      else if (space !== null) add(' ', space)
      space = null
      if (width <= maxWidth || line.pieces.length > 0) {
        for (const part of token.parts) add(part.text, part.face)
        continue
      }
      // a word wider than a line: as many letters as fit on each
      for (const part of token.parts) {
        for (const ch of part.text) {
          if (line.pieces.length > 0 && line.width + measure(ch, part.face) > maxWidth) newLine()
          add(ch, part.face)
        }
      }
    }
  }
  if (line.pieces.length > 0 || lines.length === 0) lines.push(line)
  return lines
}

export interface CharacterSet {
  has(codePoint: number): boolean
}

/**
 * `text` in spans, each drawn by the first of `fonts` that has its characters. A character none of them has becomes
 * "?" in the first font, rather than the empty box a PDF reader would draw.
 */
export function fallbackSpans(text: string, fonts: readonly CharacterSet[]): { text: string; font: number }[] {
  const out: { text: string; font: number }[] = []
  for (const ch of text) {
    const cp = ch.codePointAt(0)!
    const found = fonts.findIndex((f) => f.has(cp))
    const [font, drawn] = found >= 0 ? [found, ch] : [0, '?']
    const last = out.at(-1)
    if (last && last.font === font) last.text += drawn
    else out.push({ text: drawn, font })
  }
  return out
}
