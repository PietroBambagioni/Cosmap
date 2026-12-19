/**
 * The PDF atlas export: every map drawn out of sight as the canvas draws it (every zoom level shown), rendered to a
 * JPEG through the PNG export's path, then written into one PDF with the lore. Loaded only when an atlas is exported,
 * so the PDF library stays out of the editor's bundle.
 */
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Background, posterRect } from '../editor/Canvas'
import type { MapDoc, ProjectDoc } from '../model/types'
import { DefPrefix } from '../render/ids'
import { MapView } from '../render/MapView'
import { edgeColor } from '../render/paint'
import { loadAtlasFonts } from './atlasFonts'
import { writeAtlas, type RenderedMap } from './atlasPdf'
import { planAtlas } from './atlasPlan'
import { measureExport, renderImage } from './png'
import { pngSize } from './pngMath'

/** JPEG keeps map pages a few MB at most; at this quality its artifacts don't show at the sizes offered. */
const JPEG_QUALITY = 0.9

export async function exportAtlas(doc: ProjectDoc, longSide: number, onProgress: (step: string) => void): Promise<Blob> {
  const plan = planAtlas(doc)
  onProgress('Loading fonts…')
  const fonts = await loadAtlasFonts()
  const rendered: RenderedMap[] = []
  for (const [i, { map }] of plan.maps.entries()) {
    onProgress(`Drawing map ${i + 1} of ${plan.maps.length}…`)
    rendered.push(await renderMap(doc, map, longSide))
  }
  onProgress('Writing the PDF…')
  const bytes = await writeAtlas(doc, plan, rendered, fonts)
  return new Blob([bytes.slice()], { type: 'application/pdf' })
}

/** The map as a JPEG whose longer side is `longSide` pixels (less if the browser's canvas can't be that large). */
async function renderMap(doc: ProjectDoc, map: MapDoc, longSide: number): Promise<RenderedMap> {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  // laid out, so text can be measured, but out of sight
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:800px;height:600px;overflow:hidden;visibility:hidden;pointer-events:none'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    // what the canvas's export group holds (see Canvas.tsx and png.ts)
    flushSync(() =>
      root.render(
        <svg xmlns="http://www.w3.org/2000/svg">
          <DefPrefix.Provider value={`atlas-${map.id}`}>
            <g data-export="">
              <Background map={map} rect={posterRect(map)} />
              <g data-export-content="">
                <MapView doc={doc} map={map} zoom={1} ignoreZoom />
              </g>
            </g>
          </DefPrefix.Provider>
        </svg>,
      ),
    )
    const svg = host.querySelector('svg')
    if (!svg) throw new Error(`the map "${map.name}" could not be drawn`)
    // laying the text out starts loading the fonts it needs; labels measured before they came measure again
    svg.getBBox()
    await document.fonts.ready
    await new Promise((resolve) => setTimeout(resolve, 0))
    const area = measureExport(svg)
    const edge = edgeColor(map.background)
    const blob = await renderImage(svg, area, edge, pngSize(area, longSide / Math.max(area.w, area.h)), { type: 'image/jpeg', quality: JPEG_QUALITY })
    return { mapId: map.id, jpeg: new Uint8Array(await blob.arrayBuffer()), area, edge }
  } finally {
    root.unmount()
    host.remove()
  }
}
