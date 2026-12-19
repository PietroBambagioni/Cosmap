import { useSyncExternalStore } from 'react'

export type Route = { page: 'projects' } | { page: 'credits' } | { page: 'project'; projectId: string }

function parse(hash: string): Route {
  if (hash === '#/credits') return { page: 'credits' }
  const match = /^#\/p\/([A-Za-z0-9_-]+)$/.exec(hash)
  return match?.[1] ? { page: 'project', projectId: match[1] } : { page: 'projects' }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return parse(hash)
}

export function projectHref(projectId: string): string {
  return `#/p/${projectId}`
}
