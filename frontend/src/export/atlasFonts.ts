/**
 * The font files the PDF atlas embeds. pdf-lib's font subsetter reads WOFF but not WOFF2, so these are the bundled
 * fonts' .woff files, Latin and Latin Extended subsets of each face.
 */
import cinzelExt from '@fontsource/cinzel/files/cinzel-latin-ext-600-normal.woff?url'
import cinzel from '@fontsource/cinzel/files/cinzel-latin-600-normal.woff?url'
import boldItalicExt from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-700-italic.woff?url'
import boldExt from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-700-normal.woff?url'
import italicExt from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-500-italic.woff?url'
import regularExt from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-500-normal.woff?url'
import boldItalic from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-italic.woff?url'
import bold from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff?url'
import italic from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff?url'
import regular from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff?url'
import type { AtlasFonts } from './atlasPdf'

async function load(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`could not load the font ${url}: HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

export async function loadAtlasFonts(): Promise<AtlasFonts> {
  const face = (...urls: string[]) => Promise.all(urls.map(load))
  const [display, r, i, b, bi] = await Promise.all([
    face(cinzel, cinzelExt),
    face(regular, regularExt),
    face(italic, italicExt),
    face(bold, boldExt),
    face(boldItalic, boldItalicExt),
  ])
  return { display, regular: r, italic: i, bold: b, boldItalic: bi }
}
