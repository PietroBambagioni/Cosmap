import { describe, expect, it } from 'vitest'
import { loreBlocks } from './loreBlocks'

const plain = (text: string) => ({ text, bold: false, italic: false })

describe('loreBlocks', () => {
  it('reads headings and paragraphs, a soft line break as a space', () => {
    expect(loreBlocks('# Golden Hall\n\nWhere the gods\nfeast.')).toEqual([
      { type: 'heading', level: 1, runs: [plain('Golden Hall')] },
      { type: 'paragraph', runs: [plain('Where the gods feast.')] },
    ])
  })

  it('keeps bold and italic, nested, and merges text of one style', () => {
    expect(loreBlocks('Home of the *Weavers* and **the _old_ ones**.')).toEqual([
      {
        type: 'paragraph',
        runs: [
          plain('Home of the '),
          { text: 'Weavers', bold: false, italic: true },
          plain(' and '),
          { text: 'the ', bold: true, italic: false },
          { text: 'old', bold: true, italic: true },
          { text: ' ones', bold: true, italic: false },
          plain('.'),
        ],
      },
    ])
  })

  it('reads ordered and unordered lists, nested ones included', () => {
    expect(loreBlocks('3. first\n4. second\n   - inner')).toEqual([
      {
        type: 'list',
        ordered: true,
        start: 3,
        items: [
          [{ type: 'paragraph', runs: [plain('first')] }],
          [
            { type: 'paragraph', runs: [plain('second')] },
            { type: 'list', ordered: false, start: 1, items: [[{ type: 'paragraph', runs: [plain('inner')] }]] },
          ],
        ],
      },
    ])
  })

  it('keeps the words of links, the alt text of images and the letters of code; a hard break is a newline', () => {
    expect(loreBlocks('See [the map](https://example.com) ![a gate](g.png) `x`  \nnext')).toEqual([
      { type: 'paragraph', runs: [plain('See the map a gate x\nnext')] },
    ])
  })

  it('drops raw HTML, as the lore cards do', () => {
    expect(loreBlocks('<div>hidden</div>\n\nshown <b>too</b>')).toEqual([{ type: 'paragraph', runs: [plain('shown too')] }])
  })

  it('reads quotes and rules, and nothing from empty lore', () => {
    expect(loreBlocks('> spoken\n\n---')).toEqual([{ type: 'quote', blocks: [{ type: 'paragraph', runs: [plain('spoken')] }] }, { type: 'rule' }])
    expect(loreBlocks('  \n')).toEqual([])
  })
})
