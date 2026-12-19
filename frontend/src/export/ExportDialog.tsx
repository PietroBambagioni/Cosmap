import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'
import { getMap } from '../model/selectors'
import { edgeColor } from '../render/paint'
import { currentDoc } from '../store/document'
import { useEditor } from '../store/editor'
import { saveNow, useProject } from '../store/project'
import { downloadBlob, fileSlug, measureExport, renderImage } from './png'
import { pngSize } from './pngMath'

const SCALES = [1, 2, 4, 8] as const
/** Pixels on the longer side of each map page of the PDF atlas. */
const PDF_RESOLUTIONS = [
  { px: 2048, label: 'Draft' },
  { px: 4096, label: 'Standard' },
  { px: 8192, label: 'High' },
] as const

function canvasSvg(): SVGSVGElement | null {
  return document.querySelector<SVGSVGElement>('svg[data-testid="canvas"]')
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const [scale, setScale] = useState<number>(2)
  const [pdfSide, setPdfSide] = useState<number>(4096)
  const [busy, setBusy] = useState<'png' | 'pdf' | 'viewer' | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const dialog = useRef<HTMLDivElement>(null)
  // Keep focus inside, so Escape closes the dialog and no key reaches the map behind it: on opening, and after
  // an export, when the button that was clicked has been disabled and so has dropped focus.
  useEffect(() => {
    if (!busy && !dialog.current?.contains(document.activeElement)) dialog.current?.focus()
  }, [busy])
  const [error, setError] = useState<string | null>(null)
  // measured once: the dialog covers the canvas, so nothing moves while it is open
  const [area] = useState(() => {
    const svg = canvasSvg()
    return svg ? measureExport(svg) : null
  })
  const size = area ? pngSize(area, scale) : null

  const run = async (kind: 'png' | 'pdf' | 'viewer', job: () => Promise<void>) => {
    setBusy(kind)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const exportPng = () =>
    run('png', async () => {
      const svg = canvasSvg()
      const map = getMap(currentDoc(), useEditor.getState().mapId)
      if (!svg || !area || !size || !map) throw new Error('the map is not drawn')
      const blob = await renderImage(svg, area, edgeColor(map.background), size)
      downloadBlob(blob, `${fileSlug(currentDoc().name)}-${fileSlug(map.name)}.png`)
    })

  const exportPdf = () =>
    run('pdf', async () => {
      const { exportAtlas } = await import('./atlas')
      const doc = currentDoc()
      const blob = await exportAtlas(doc, pdfSide, setProgress)
      downloadBlob(blob, `${fileSlug(doc.name)}.pdf`)
    })

  const exportViewer = () =>
    run('viewer', async () => {
      const id = useProject.getState().projectId
      if (!id) throw new Error('no project is open')
      await saveNow()
      const { blob, filename } = await api.exportViewer(id)
      downloadBlob(blob, filename)
    })

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} className="modal export-dialog" role="dialog" aria-modal="true" aria-label="Export" tabIndex={-1} onKeyDown={(e) => {
          // keys here must not edit the map behind the dialog
          e.stopPropagation()
          if (e.key === 'Escape' && !busy) onClose()
        }}
      >
        <header className="modal-header">
          <h2>Export</h2>
          <button onClick={onClose} disabled={busy !== null}>
            Close
          </button>
        </header>
        <div className="modal-body">
          <section>
            <h3>Image (PNG)</h3>
            <p className="muted hint">The current map, as it shows at this zoom level.</p>
            <div className="row">
              <label className="field">
                <span>Scale</span>
                <select aria-label="Scale" value={scale} onChange={(e) => setScale(Number(e.target.value))}>
                  {SCALES.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              {size && (
                <span className="align-end" data-testid="png-size">
                  {size.width} × {size.height} px
                </span>
              )}
            </div>
            {size?.capped && <p className="muted hint">Reduced to fit the browser's limit of 16384 px per side.</p>}
            <button className="primary" onClick={exportPng} disabled={busy !== null || !size}>
              {busy === 'png' ? 'Rendering…' : 'Download PNG'}
            </button>
          </section>
          <section>
            <h3>Atlas (PDF)</h3>
            <p className="muted hint">
              Every map on its own page, with every zoom level shown, then the lore. Worlds, enter badges and doors lead where they do in the
              explore mode. Opens in any PDF reader.
            </p>
            <div className="row">
              <label className="field">
                <span>Resolution</span>
                <select aria-label="Resolution" value={pdfSide} onChange={(e) => setPdfSide(Number(e.target.value))}>
                  {PDF_RESOLUTIONS.map((r) => (
                    <option key={r.px} value={r.px}>
                      {r.label}, {r.px} px
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button className="primary" onClick={exportPdf} disabled={busy !== null}>
              {busy === 'pdf' ? (progress ?? 'Preparing…') : 'Download PDF'}
            </button>
          </section>
          <section>
            <h3>Viewer (HTML)</h3>
            <p className="muted hint">One file with the whole project, to explore offline: lore, submaps and routes. Opens in any browser.</p>
            <button className="primary" onClick={exportViewer} disabled={busy !== null}>
              {busy === 'viewer' ? 'Preparing…' : 'Download viewer'}
            </button>
          </section>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
