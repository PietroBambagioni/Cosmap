import { memo, useMemo } from 'react'
import { pathData } from '../model/geometry'
import { reversed } from '../model/pathEdits'
import { resolveTextLook, type ResolvedTextLook, type StyleContext } from '../model/styles'
import type { PathNode, TextLabel } from '../model/types'
import { useDefId } from './ids'
import { useLinkPath } from './linkPaths'
import { PlacedText } from './PlacedText'
import { displayText, textStyle } from './text'

export const TextShape = memo(function TextShape({ text, ctx }: { text: TextLabel; ctx: StyleContext }) {
  const look = useMemo(() => resolveTextLook(ctx, text.styleId, text.overrides), [ctx, text.styleId, text.overrides])
  return (
    <g data-id={text.id} className="el el-text">
      <TextOnPlacement id={text.id} text={text.text} look={look} placement={text.placement} />
    </g>
  )
})

/** Text at a point, along its own path, or along a link. */
export function TextOnPlacement({ id, text, look, placement }: { id: string; text: string; look: ResolvedTextLook; placement: TextLabel['placement'] }) {
  const linkNodes = useLinkPath(placement.type === 'link' ? placement.linkId : null)
  if (placement.type === 'point') return <PlacedText text={text} look={look} placement={placement} />
  const nodes = placement.type === 'path' ? placement.nodes : linkNodes
  if (!nodes || nodes.length < 2) return null
  return <PathText id={id} text={text} look={look} nodes={nodes} offset={placement.offset} dy={placement.dy} />
}

/** Text centred at `offset` along a path, flipped when the path runs right to left so it reads upright. */
function PathText({ id, text, look, nodes, offset, dy }: { id: string; text: string; look: ResolvedTextLook; nodes: PathNode[]; offset: number; dy: number }) {
  const pathId = useDefId()(`textpath-${id}`)
  const flip = nodes[0]!.x > nodes.at(-1)!.x
  const d = pathData(flip ? reversed(nodes) : nodes, false)
  const at = flip ? 1 - offset : offset
  return (
    <>
      <defs>
        <path id={pathId} d={d} />
      </defs>
      <text dy={dy} style={textStyle(look)}>
        <textPath href={`#${pathId}`} startOffset={`${at * 100}%`} textAnchor="middle">
          {displayText(text, look)}
        </textPath>
      </text>
    </>
  )
}
