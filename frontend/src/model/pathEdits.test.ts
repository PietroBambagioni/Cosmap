import { describe, expect, it } from 'vitest'
import { pathData } from './geometry'
import { insertNode, removeNode, reversed, toggleSmoothNode } from './pathEdits'
import type { PathNode } from './types'

const corner = (x: number, y: number): PathNode => ({ x, y, handleIn: null, handleOut: null })

describe('path edits', () => {
  it('inserts in the closing segment of a closed path', () => {
    const nodes = [corner(0, 0), corner(100, 0), corner(100, 100)]
    expect(insertNode(nodes, true, 2)).toBe(3)
    expect(nodes[3]).toMatchObject({ x: 50, y: 50 })
  })

  it('toggles smoothness using the wrap-around neighbours of a closed path', () => {
    const nodes = [corner(0, 0), corner(100, 0), corner(100, 100)]
    toggleSmoothNode(nodes, true, 0)
    expect(nodes[0]?.handleOut).toEqual({ x: 0, y: -25 }) // a quarter of next (100,0) minus prev (100,100)
    toggleSmoothNode(nodes, true, 0)
    expect(nodes[0]?.handleOut).toBeNull()
  })

  it('keeps a minimum number of nodes', () => {
    const nodes = [corner(0, 0), corner(1, 0), corner(1, 1)]
    expect(removeNode(nodes, 0, 3)).toBe(false)
    expect(removeNode([...nodes, corner(0, 1)], 0, 3)).toBe(true)
  })

  it('reverses a path, swapping handles', () => {
    const nodes = [
      { x: 0, y: 0, handleIn: null, handleOut: { x: 10, y: 0 } },
      { x: 100, y: 0, handleIn: { x: -10, y: 5 }, handleOut: null },
    ]
    expect(pathData(reversed(nodes), false)).toBe('M100 0 C90 5 10 0 0 0')
  })
})
