import { describe, expect, it } from 'vitest'
import { change, HISTORY_LIMIT, redo, undo, type History } from './history'

interface State {
  x: number
  items: string[]
}

const start = (): History<State> => ({ present: { x: 0, items: [] }, past: [], future: [] })

describe('history', () => {
  it('undoes and redoes a change', () => {
    const h1 = change(start(), (d) => void (d.x = 5), null)
    expect(h1.present.x).toBe(5)
    const h2 = undo(h1)
    expect(h2.present.x).toBe(0)
    expect(redo(h2).present.x).toBe(5)
  })

  it('ignores changes that change nothing', () => {
    const h = start()
    expect(change(h, () => {}, null)).toBe(h)
  })

  it('merges changes of the same gesture into one entry', () => {
    let h = start()
    for (let i = 1; i <= 10; i++) h = change(h, (d) => void (d.x = i), 'drag-1')
    expect(h.past).toHaveLength(1)
    expect(undo(h).present.x).toBe(0)
  })

  it('keeps different gestures and null gestures separate', () => {
    let h = start()
    h = change(h, (d) => void (d.x = 1), 'drag-1')
    h = change(h, (d) => void (d.x = 2), 'drag-2')
    h = change(h, (d) => void d.items.push('a'), null)
    h = change(h, (d) => void d.items.push('b'), null)
    expect(h.past).toHaveLength(4)
    expect(undo(undo(h)).present).toEqual({ x: 2, items: [] })
  })

  it('does not merge a redone entry with the next gesture of the same id', () => {
    let h = change(start(), (d) => void (d.x = 1), 'g')
    h = redo(undo(h))
    h = change(h, (d) => void (d.x = 2), 'g')
    expect(h.past).toHaveLength(2)
  })

  it('drops the redo stack on a new change', () => {
    let h = change(start(), (d) => void (d.x = 1), null)
    h = undo(h)
    h = change(h, (d) => void (d.x = 7), null)
    expect(h.future).toHaveLength(0)
    expect(redo(h)).toBe(h)
  })

  it('caps the history length', () => {
    let h = start()
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = change(h, (d) => void (d.x = i + 1), null)
    expect(h.past).toHaveLength(HISTORY_LIMIT)
  })
})
