import type { Conflict, HTTPValidationError, ProjectDoc, ProjectOut, ProjectSummary } from '../model/types'

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** The project changed on the server since the revision we based our edit on. */
export class ConflictError extends ApiError {
  readonly currentRevision: number

  constructor(body: Conflict) {
    super(409, body.detail)
    this.name = 'ConflictError'
    this.currentRevision = body.currentRevision
  }
}

/** The server rejected the document (422): a bug in the editor, not a user error. */
export class InvalidDocumentError extends ApiError {
  readonly issues: string[]

  constructor(body: HTTPValidationError) {
    const issues = (body.detail ?? []).map((e) => `${e.loc.join('.')}: ${e.msg}`)
    super(422, issues[0] ?? 'invalid document')
    this.name = 'InvalidDocumentError'
    this.issues = issues
  }
}

/** A short reason for a failed request, to show after "Not saved: " or "Couldn't open this project: ". */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'project not found on the server'
    if (error.status >= 500) return `server error (HTTP ${error.status})`
    return `the server refused the request (HTTP ${error.status}: ${error.message})`
  }
  // fetch rejects with a TypeError when the request never got an answer
  if (error instanceof TypeError) return 'server unreachable'
  return error instanceof Error ? error.message : String(error)
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T
  }
  const payload: unknown = await response.json().catch(() => null)
  if (response.status === 409) throw new ConflictError(payload as Conflict)
  if (response.status === 422) throw new InvalidDocumentError(payload as HTTPValidationError)
  const detail = (payload as { detail?: unknown } | null)?.detail
  throw new ApiError(response.status, typeof detail === 'string' ? detail : response.statusText)
}

export const api = {
  listProjects: () => request<ProjectSummary[]>('GET', '/projects'),
  createProject: (name: string) => request<ProjectOut>('POST', '/projects', { name }),
  getProject: (id: string) => request<ProjectOut>('GET', `/projects/${encodeURIComponent(id)}`),
  saveProject: (id: string, baseRevision: number, doc: ProjectDoc) =>
    request<ProjectOut>('PUT', `/projects/${encodeURIComponent(id)}`, { baseRevision, doc }),
  deleteProject: (id: string) => request<void>('DELETE', `/projects/${encodeURIComponent(id)}`),
  /** The saved project as a single-file HTML viewer. */
  exportViewer: async (id: string): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/projects/${encodeURIComponent(id)}/viewer.html`)
    if (!response.ok) {
      const detail = ((await response.json().catch(() => null)) as { detail?: unknown } | null)?.detail
      throw new ApiError(response.status, typeof detail === 'string' ? detail : response.statusText)
    }
    const filename = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'worldmap.html'
    return { blob: await response.blob(), filename }
  },
}
