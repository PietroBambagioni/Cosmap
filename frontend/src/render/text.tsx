import { useSyncExternalStore, type CSSProperties } from 'react'
import type { ResolvedTextLook } from '../model/styles'

export function displayText(text: string, look: ResolvedTextLook): string {
  return look.uppercase ? text.toUpperCase() : text
}

export function textStyle(look: ResolvedTextLook): CSSProperties {
  return {
    fontFamily: `'${look.fontFamily}', serif`,
    fontSize: look.fontSize,
    fontWeight: look.fontWeight,
    fontStyle: look.italic ? 'italic' : 'normal',
    letterSpacing: `${look.letterSpacing}em`,
    fill: look.color,
    stroke: look.outline.width > 0 ? look.outline.color : 'none',
    strokeWidth: look.outline.width,
    strokeLinejoin: 'round',
    paintOrder: 'stroke',
  }
}

let fontsVersion = 0

function subscribeFonts(onChange: () => void): () => void {
  const handler = () => {
    fontsVersion += 1
    onChange()
  }
  document.fonts.addEventListener('loadingdone', handler)
  return () => document.fonts.removeEventListener('loadingdone', handler)
}

/** Changes whenever web fonts finish loading, so measured text can be re-measured. */
export function useFontsVersion(): number {
  return useSyncExternalStore(subscribeFonts, () => fontsVersion)
}
