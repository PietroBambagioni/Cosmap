import { iconPathData } from '../../model/emblem'

export interface IconEntry {
  name: string
  d: string
}

let catalogue: Promise<IconEntry[]> | null = null

/** The game-icons set (about 4000 icons, several MB), loaded on first use. */
export function loadIcons(): Promise<IconEntry[]> {
  catalogue ??= import('@iconify-json/game-icons')
    .then(({ icons }) =>
      Object.entries(icons.icons).flatMap(([name, icon]) => {
        const d = icon.hidden ? null : iconPathData(icon.body)
        return d ? [{ name, d }] : []
      }),
    )
    .catch((error: unknown) => {
      catalogue = null // allow a retry
      throw error
    })
  return catalogue
}

/** Icons whose name contains every word of the query. */
export function searchIcons(icons: readonly IconEntry[], query: string, limit: number): IconEntry[] {
  const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean)
  const out: IconEntry[] = []
  for (const icon of icons) {
    if (words.every((w) => icon.name.includes(w))) out.push(icon)
    if (out.length >= limit) break
  }
  return out
}
