import { createContext, useContext } from 'react'

/** Prefix for SVG def ids, so two map views on one page never clash. */
export const DefPrefix = createContext('wm')

export function useDefId(): (suffix: string) => string {
  const prefix = useContext(DefPrefix)
  return (suffix) => `${prefix}-${suffix}`
}
