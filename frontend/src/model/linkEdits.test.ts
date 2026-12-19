import { describe, expect, it } from 'vitest'
import { endHandleTo, insertVia, toggleEndTangent, toggleSmooth } from './linkEdits'
import { linkNodes } from './linkPath'
import type { Link } from './types'

const A = { center: { x: 0, y: 0 }, radius: 10 }
const B = { center: { x: 100, y: 0 }, radius: 10 }
const path = (): Pick<Link, 'via' | 'sourceHandle' | 'targetHandle'> => ({ via: [], sourceHandle: null, targetHandle: null })

describe('link path edits', () => {
  it('inserts a smooth via node at a segment midpoint', () => {
    const link = path()
    expect(insertVia(link, linkNodes(link, A, B), 0)).toBe(0)
    expect(link.via).toEqual([{ x: 50, y: 0, handleIn: { x: -20, y: -0 }, handleOut: { x: 20, y: 0 } }])
  })

  it('toggles a via node between smooth and corner', () => {
    const link = path()
    link.via = [{ x: 50, y: 40, handleIn: null, handleOut: null }]
    toggleSmooth(link, linkNodes(link, A, B), 0)
    expect(link.via[0]?.handleOut).not.toBeNull()
    toggleSmooth(link, linkNodes(link, A, B), 0)
    expect(link.via[0]).toEqual({ x: 50, y: 40, handleIn: null, handleOut: null })
  })

  it('toggles end tangents', () => {
    const link = path()
    toggleEndTangent(link, linkNodes(link, A, B), 'source')
    expect(link.sourceHandle?.x).toBeCloseTo(80 / 3)
    expect(link.sourceHandle?.y).toBeCloseTo(0)
    toggleEndTangent(link, linkNodes(link, A, B), 'target')
    expect(link.targetHandle?.x).toBeCloseTo(-80 / 3)
    toggleEndTangent(link, linkNodes(link, A, B), 'source')
    expect(link.sourceHandle).toBeNull()
  })

  it('computes an end handle relative to the point on the circle', () => {
    expect(endHandleTo(A, { x: 0, y: -40 })).toEqual({ x: 0, y: -30 })
  })
})
