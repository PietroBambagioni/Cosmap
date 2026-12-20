import type { Group, Link, LinkLook, ProjectDoc, TextLook, World, WorldLook } from './types'

type Complete<T> = { [K in keyof T]: NonNullable<T[K]> }

export type ResolvedWorldLook = Complete<WorldLook>
export type ResolvedLinkLook = Complete<LinkLook>
export type ResolvedTextLook = Complete<TextLook>

export type StyleContext = Pick<ProjectDoc, 'styles' | 'defaults'>

/** Merge looks from lowest to highest priority; null fields inherit. */
function merge<T extends object>(layers: readonly (T | undefined)[]): T {
  const out: Record<string, unknown> = {}
  for (const layer of layers) {
    if (!layer) continue
    for (const [key, value] of Object.entries(layer)) {
      if (value !== null && value !== undefined) out[key] = value
    }
  }
  return out as T
}

/**
 * overrides > world style > group world style > project defaults. A world with neither style takes the first world
 * style, the default; the project defaults only fill in what the styles leave unset.
 */
export function resolveWorldLook(ctx: StyleContext, world: World, group: Group | undefined): ResolvedWorldLook {
  const byId = (id: string | null | undefined) =>
    id ? ctx.styles.world.find((s) => s.id === id)?.look : undefined
  const groupStyle = byId(group?.worldStyleId)
  const own = byId(world.styleId) ?? (groupStyle ? undefined : ctx.styles.world[0]?.look)
  return merge<WorldLook>([ctx.defaults.world, groupStyle, own, world.overrides]) as ResolvedWorldLook
}

/** overrides > link style, or with none the first link style > project defaults. */
export function resolveLinkLook(ctx: StyleContext, styleId: string | null, overrides: LinkLook): ResolvedLinkLook {
  const style = ctx.styles.link.find((s) => s.id === styleId)?.look ?? ctx.styles.link[0]?.look
  return merge<LinkLook>([ctx.defaults.link, style, overrides]) as ResolvedLinkLook
}

/** The markers drawn at a link's ends. A two-way link without a start marker of its own repeats the end marker there. */
export function linkMarkers(
  look: ResolvedLinkLook,
  direction: Link['direction'],
): { start: ResolvedLinkLook['startMarker']; end: ResolvedLinkLook['endMarker'] } {
  const start = direction === 'both' && look.startMarker === 'none' ? look.endMarker : look.startMarker
  return { start, end: look.endMarker }
}

/** overrides > text style, or with none the first text style > project defaults. */
export function resolveTextLook(ctx: StyleContext, styleId: string | null, overrides?: TextLook): ResolvedTextLook {
  const style = ctx.styles.text.find((s) => s.id === styleId)?.look ?? ctx.styles.text[0]?.look
  return merge<TextLook>([ctx.defaults.text, style, overrides]) as ResolvedTextLook
}

export const EMPTY_WORLD_LOOK: WorldLook = { fill: null, border: null, glow: null, accent: null, pulse: null }

export const EMPTY_LINK_LOOK: LinkLook = {
  color: null,
  endColor: null,
  width: null,
  endWidth: null,
  dash: null,
  glow: null,
  outline: null,
  startMarker: null,
  endMarker: null,
  markerColor: null,
  wobble: null,
  meander: null,
  opacity: null,
  flow: null,
}

export const EMPTY_TEXT_LOOK: TextLook = {
  fontFamily: null,
  fontSize: null,
  fontWeight: null,
  italic: null,
  letterSpacing: null,
  uppercase: null,
  color: null,
  outline: null,
}

/** Whether anything in the project moves in Explore mode: a link that flows, a world whose glow breathes, an ornament that turns. */
export function hasMotion(doc: ProjectDoc): boolean {
  return doc.maps.some((map) =>
    map.elements.some((e) => {
      if (e.kind === 'link') return resolveLinkLook(doc, e.styleId, e.overrides).flow > 0
      if (e.kind === 'ornament') return e.spin !== 0
      if (e.kind !== 'world') return false
      const group = e.groupId ? map.elements.find((g): g is Group => g.kind === 'group' && g.id === e.groupId) : undefined
      const look = resolveWorldLook(doc, e, group)
      return look.pulse > 0 && look.glow.radius > 0 && look.glow.opacity > 0
    }),
  )
}
