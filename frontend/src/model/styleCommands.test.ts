import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { addStyle, deleteStyle, duplicateStyle, styleUsage } from './styleCommands'
import { group, link, testDoc, world } from './testDoc'

describe('style commands', () => {
  it('adds, duplicates and deletes styles, clearing references', () => {
    let worldStyle = ''
    let textStyle = ''
    let doc = produce(testDoc(), (d) => {
      worldStyle = addStyle(d, 'world', 'Red')
      textStyle = addStyle(d, 'text', 'Big')
    })
    doc = produce(doc, (d) => {
      d.maps[0]!.elements = [
        world('a', 0, 0, { styleId: worldStyle, label: { visible: true, variant: 'plain', dx: 0, dy: 0, textStyleId: textStyle } }),
        world('b', 10, 0),
        group('g', { worldStyleId: worldStyle }),
        link('ab', ['root', 'a'], ['root', 'b']),
      ]
    })
    expect(styleUsage(doc, 'world', worldStyle)).toBe(2)
    expect(styleUsage(doc, 'text', textStyle)).toBe(1)

    let copy: string | null = null
    doc = produce(doc, (d) => {
      copy = duplicateStyle(d, 'world', worldStyle)
    })
    expect(doc.styles.world.map((s) => s.name)).toEqual(['Red', 'Red copy'])
    expect(copy).not.toBe(worldStyle)

    doc = produce(doc, (d) => {
      deleteStyle(d, 'world', worldStyle)
      deleteStyle(d, 'text', textStyle)
    })
    const [a, , g] = doc.maps[0]!.elements
    expect(a?.kind === 'world' && [a.styleId, a.label.textStyleId]).toEqual([null, null])
    expect(g?.kind === 'group' && g.worldStyleId).toBe(null)
    expect(doc.styles.world.map((s) => s.name)).toEqual(['Red copy'])
  })
})
