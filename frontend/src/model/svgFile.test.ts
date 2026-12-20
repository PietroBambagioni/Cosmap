import { describe, expect, it } from 'vitest'
import { MAX_SVG_BYTES, svgAspect } from './svgFile'

describe('svgAspect', () => {
  it('takes the viewBox, else width and height, else 1', () => {
    expect(svgAspect('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 144" width="10" height="10"/>')).toBe(600 / 144)
    expect(svgAspect('<svg width="300px" height="150px"></svg>')).toBe(2)
    expect(svgAspect('<svg width="100%" height="50%"></svg>')).toBe(1)
    expect(svgAspect('<svg></svg>')).toBe(1)
  })

  it('looks past a prolog, comments and a doctype, but takes nothing that is not an SVG document', () => {
    expect(svgAspect('\uFEFF<?xml version="1.0"?>\n<!-- made by hand -->\n<!DOCTYPE svg>\n<svg viewBox="0,0,4,2"/>')).toBe(2)
    expect(svgAspect('<!-- a <svg viewBox="0 0 9 1"> in a comment --><!doctype svg><?pi?><svg viewBox="0 0 3 1"/>')).toBe(3)
    expect(svgAspect('<html><body><svg viewBox="0 0 4 2"/></body></html>')).toBeNull()
    expect(svgAspect('<!-- never closed <svg viewBox="0 0 4 2"/>')).toBeNull()
    expect(svgAspect('<?xml never closed <svg viewBox="0 0 4 2"/>')).toBeNull()
    expect(svgAspect('')).toBeNull()
  })

  it('reads a hostile file of the largest size at once (the prolog scan is linear)', () => {
    for (const unit of ['<?', '<!--', '<!DOCTYPE', '<?x?>']) {
      const text = unit.repeat(Math.floor(MAX_SVG_BYTES / unit.length))
      const start = performance.now()
      expect(svgAspect(text)).toBeNull()
      expect(svgAspect(`${text}<svg viewBox="0 0 2 1"/>`)).toBe(unit === '<?x?>' ? 2 : null)
      // the quadratic regex this replaced took about a minute on the first of these
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })
})
