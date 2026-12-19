import { createContext, useContext } from 'react'
import type { PathNode } from '../model/types'

/** The anchors of every link drawn in the current map, for text that follows a link. */
export const LinkPaths = createContext<ReadonlyMap<string, PathNode[]>>(new Map())

export function useLinkPath(linkId: string | null): PathNode[] | undefined {
  const paths = useContext(LinkPaths)
  return linkId ? paths.get(linkId) : undefined
}
