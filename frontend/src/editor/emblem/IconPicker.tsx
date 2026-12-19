import { useEffect, useState } from 'react'
import { loadIcons, searchIcons, type IconEntry } from './icons'

const LIMIT = 120

export function IconPicker({ onPick }: { onPick: (icon: IconEntry) => void }) {
  const [icons, setIcons] = useState<IconEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    let live = true
    loadIcons().then(
      (all) => live && setIcons(all),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      live = false
    }
  }, [])
  const results = icons ? searchIcons(icons, query, LIMIT) : []
  return (
    <div className="icon-picker">
      <input aria-label="Search icons" placeholder="Search icons: tree, skull, tower…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      {error && <p className="error">Could not load the icons: {error}</p>}
      {!icons && !error && <p className="muted">Loading icons…</p>}
      {icons && (
        <>
          <div className="icon-grid">
            {results.map((icon) => (
              <button key={icon.name} className="icon-cell" aria-label={icon.name} title={icon.name} onClick={() => onPick(icon)}>
                <svg viewBox="0 0 512 512">
                  <path d={icon.d} fill="currentColor" />
                </svg>
              </button>
            ))}
          </div>
          <p className="muted hint">
            {results.length === LIMIT ? `First ${LIMIT} matches; refine the search.` : `${results.length} matches.`} Icons from game-icons.net, CC BY 3.0.
          </p>
        </>
      )}
    </div>
  )
}
