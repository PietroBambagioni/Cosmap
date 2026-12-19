/**
 * Lore Markdown as the blocks a PDF page can lay out: headings, paragraphs, lists, quotes and rules, with bold and
 * italic text. It is parsed by the same CommonMark parser the lore cards use (react-markdown is built on it); what a
 * page cannot show is reduced to its text: links keep their words, images their alt text, code its letters. Raw HTML
 * is dropped, as the lore cards drop it.
 */
import type { Nodes, PhrasingContent } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'

export interface RunStyle {
  bold: boolean
  italic: boolean
}

/** Text in one style. "\n" is a line break. */
export interface Run extends RunStyle {
  text: string
}

export type Block =
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'paragraph'; runs: Run[] }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'rule' }

const PLAIN: RunStyle = { bold: false, italic: false }

export function loreBlocks(markdown: string): Block[] {
  return blocksOf(fromMarkdown(markdown).children)
}

function blocksOf(nodes: readonly Nodes[]): Block[] {
  return nodes.flatMap((node): Block[] => {
    switch (node.type) {
      case 'heading':
        return nonEmpty({ type: 'heading', level: node.depth, runs: runsOf(node.children, PLAIN) })
      case 'paragraph':
        return nonEmpty({ type: 'paragraph', runs: runsOf(node.children, PLAIN) })
      case 'code':
        return node.value ? [{ type: 'paragraph', runs: [{ text: node.value, ...PLAIN }] }] : []
      case 'list':
        return [
          {
            type: 'list',
            ordered: node.ordered ?? false,
            start: node.start ?? 1,
            items: node.children.map((item) => blocksOf(item.children)),
          },
        ]
      case 'blockquote':
        return [{ type: 'quote', blocks: blocksOf(node.children) }]
      case 'thematicBreak':
        return [{ type: 'rule' }]
      default:
        // html, definitions and anything a GFM or MDX extension would add: nothing to show
        return []
    }
  })
}

function nonEmpty(block: Extract<Block, { runs: Run[] }>): Block[] {
  return block.runs.some((r) => r.text.trim()) ? [block] : []
}

function runsOf(nodes: readonly PhrasingContent[], style: RunStyle): Run[] {
  const out: Run[] = []
  const push = (text: string, s: RunStyle) => {
    if (!text) return
    const last = out.at(-1)
    if (last && last.bold === s.bold && last.italic === s.italic) last.text += text
    else out.push({ text, ...s })
  }
  const walk = (list: readonly PhrasingContent[], s: RunStyle) => {
    for (const node of list) {
      switch (node.type) {
        case 'text':
          // a soft line break inside a paragraph reads as a space
          push(node.value.replace(/\s*\n\s*/g, ' '), s)
          break
        case 'inlineCode':
          push(node.value, s)
          break
        case 'emphasis':
          walk(node.children, { ...s, italic: true })
          break
        case 'strong':
          walk(node.children, { ...s, bold: true })
          break
        case 'link':
        case 'linkReference':
          walk(node.children, s)
          break
        case 'image':
        case 'imageReference':
          push(node.alt ?? '', s)
          break
        case 'break':
          push('\n', s)
          break
        default:
          // raw html and extension nodes
          break
      }
    }
  }
  walk(nodes, style)
  return out
}
