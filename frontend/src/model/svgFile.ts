/** An SVG file read for an image element: its proportions, and the file itself as a data URL. */

/** The largest SVG file an image takes: the file is stored in the document. */
export const MAX_SVG_BYTES = 1024 * 1024

/**
 * Width over height of the SVG document in `text`: from its root's viewBox, else its width and height, else 1.
 * Null when `text` is not an SVG document (its first element, after any prolog and comments, is not `svg`).
 */
export function svgAspect(text: string): number | null {
  const body = text.replace(/^\uFEFF/, '').replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi, '').trimStart()
  const root = /^<svg\b[^>]*>/.exec(body)?.[0]
  if (!root) return null
  const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(root)?.[2]
  const box = attribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  if (box?.length === 4 && box[2]! > 0 && box[3]! > 0) return box[2]! / box[3]!
  const width = attribute('width')
  const height = attribute('height')
  // a percentage says nothing about the drawing's own shape
  if (width && height && !width.includes('%') && !height.includes('%')) {
    const w = parseFloat(width)
    const h = parseFloat(height)
    if (w > 0 && h > 0) return w / h
  }
  return 1
}

/** The SVG `file` as a data URL, and its proportions. Rejects a file too large or not an SVG, saying why. */
export async function readSvgFile(file: File): Promise<{ href: string; aspect: number }> {
  if (file.size > MAX_SVG_BYTES) {
    throw new Error(`${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB: an image can be at most 1 MB.`)
  }
  const aspect = svgAspect(await file.text())
  if (aspect === null) throw new Error(`${file.name} is not an SVG file.`)
  const href = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error(`${file.name} could not be read.`))
    // the file's own bytes, labelled as SVG whatever type the system gave it
    reader.readAsDataURL(new Blob([file], { type: 'image/svg+xml' }))
  })
  return { href, aspect }
}
