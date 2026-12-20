import { useSyncExternalStore } from 'react'

export type Route = { page: 'projects' } | { page: 'credits' } | { page: 'project'; projectId: string }

function parse(hash: string): Route {
  if (hash === '#/credits') return { page: 'credits' }
  const match = /^#\/p\/([A-Za-z0-9_-]+)$/.exec(hash)
  return match?.[1] ? { page: 'project', projectId: match[1] } : { page: 'projects' }
}

/** The hash the app shows. It trails the address bar while a leave guard is deciding. */
let shown: string | null = null
let guard: (() => Promise<boolean>) | null = null
let deciding = false
const listeners = new Set<() => void>()

export function shownHash(): string {
  return (shown ??= window.location.hash)
}

/**
 * While set, every hash change waits for `check` before the page changes; if it answers false the address goes
 * back and the page stays. Covers links, the browser's back button and edits to the address alike.
 */
export function setLeaveGuard(check: (() => Promise<boolean>) | null): void {
  guard = check
}

async function onHashChange(): Promise<void> {
  if (deciding || window.location.hash === shownHash()) return
  if (guard) {
    deciding = true
    const leave = await guard().catch(() => false)
    deciding = false
    if (!leave) {
      // replaceState fires no hashchange
      window.history.replaceState(window.history.state, '', shownHash())
      return
    }
  }
  // the address may have moved on while the guard was deciding
  shown = window.location.hash
  for (const listener of listeners) listener()
}

const handleHashChange = () => void onHashChange()

export function subscribeHash(onChange: () => void): () => void {
  if (listeners.size === 0) {
    shownHash()
    window.addEventListener('hashchange', handleHashChange)
  }
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
    if (listeners.size === 0) window.removeEventListener('hashchange', handleHashChange)
  }
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribeHash, shownHash)
  return parse(hash)
}

export function projectHref(projectId: string): string {
  return `#/p/${projectId}`
}
