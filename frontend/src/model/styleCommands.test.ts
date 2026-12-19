import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { addStyle, deleteStyle, duplicateStyle, styleUsage } from './styleCommands'
import { group, link, testDoc, world } from './testDoc'

describe('style commands', () => {
  it('adds, duplicates and deletes styles, clearing references', () => {
    let worldStyle = ''
    let textStyle = ''
    let doc = produce(testDoc(), (d) => {
      // the first style of a kind is the default, counted for the elements with no style: these come second
      addStyle(d, 'world', 'Plain')
      addStyle(d, 'text', 'Plain')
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
    expect(doc.styles.world.map((s) => s.name)).toEqual(['Plain', 'Red', 'Red copy'])
    expect(copy).not.toBe(worldStyle)

    doc = produce(doc, (d) => {
      deleteStyle(d, 'world', worldStyle)
      deleteStyle(d, 'text', textStyle)
    })
    const [a, , g] = doc.maps[0]!.elements
    expect(a?.kind === 'world' && [a.styleId, a.label.textStyleId]).toEqual([null, null])
    expect(g?.kind === 'group' && g.worldStyleId).toBe(null)
    expect(doc.styles.world.map((s) => s.name)).toEqual(['Plain', 'Red copy'])
  })

  it('counts, for the first style, the elements that name no style and so use it', () => {
    let plain = ''
    let red = ''
    let doc = produce(testDoc(), (d) => {
      plain = addStyle(d, 'world', 'Plain')
      red = addStyle(d, 'world', 'Red')
      addStyle(d, 'text', 'Name')
    })
    doc = produce(doc, (d) => {
      d.maps[0]!.elements = [
        world('a', 0, 0),
        world('b', 10, 0, { groupId: 'styled' }),
        world('c', 20, 0, { groupId: 'bare' }),
        group('styled', { worldStyleId: red }),
        group('bare'),
      ]
    })
    // a, c (its group has no style) and the bare group; b takes its group's style
    expect(styleUsage(doc, 'world', plain)).toBe(3)
    expect(styleUsage(doc, 'world', red)).toBe(1)
    // three world labels and two group labels, none naming a style
    expect(styleUsage(doc, 'text', doc.styles.text[0]!.id)).toBe(5)
  })

  it('keeps the last style of a kind', () => {
    let only = ''
    let doc = produce(testDoc(), (d) => {
      only = addStyle(d, 'link', 'Path')
    })
    doc = produce(doc, (d) => deleteStyle(d, 'link', only))
    expect(doc.styles.link.map((s) => s.id)).toEqual([only])
  })
})
