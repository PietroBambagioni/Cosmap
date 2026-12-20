import { ApiError, ConflictError, InvalidDocumentError, describeError } from '../api/client'
import type { ProjectDoc } from '../model/types'

export type SaveStatus =
  | { state: 'saved' }
  | { state: 'pending' }
  | { state: 'saving' }
  /** Another tab saved first. Saving stops until the project is reloaded. */
  | { state: 'conflict' }
  /** The server rejected the document. Retried on the next edit. */
  | { state: 'invalid'; issues: string[] }
  /** Network failure, server error, timeout or rate limit. Retried after a delay. */
  | { state: 'offline'; message: string }
  /** The server refused the save for another reason, e.g. the project was deleted (404). Retried on the next edit. */
  | { state: 'failed'; message: string }

export type SaveFn = (doc: ProjectDoc, baseRevision: number) => Promise<number>

/**
 * Debounced saving of the whole document. Only the latest document is sent;
 * edits made while a save is in flight trigger one more save afterwards.
 */
export class Autosaver {
  private revision: number
  private latest: ProjectDoc | null = null
  private saved: ProjectDoc | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight: Promise<void> | null = null
  private stopped = false
  private readonly save: SaveFn
  private readonly onStatus: (status: SaveStatus) => void
  private readonly delayMs: number
  private readonly retryMs: number

  constructor(options: {
    revision: number
    save: SaveFn
    onStatus: (status: SaveStatus) => void
    delayMs?: number
    retryMs?: number
  }) {
    this.revision = options.revision
    this.save = options.save
    this.onStatus = options.onStatus
    this.delayMs = options.delayMs ?? 800
    this.retryMs = options.retryMs ?? 5000
  }

  /** Mark `doc` as the version on the server, e.g. right after loading it. */
  baseline(doc: ProjectDoc): void {
    this.saved = doc
    this.latest = doc
  }

  get dirty(): boolean {
    return this.latest !== this.saved
  }

  schedule(doc: ProjectDoc): void {
    if (this.stopped || doc === this.latest) return
    this.latest = doc
    this.onStatus({ state: 'pending' })
    this.arm(this.delayMs)
  }

  /** Save now, e.g. before navigating away. A save in flight finishes first, then the edits made meanwhile are saved. */
  async flush(): Promise<void> {
    while (this.inFlight) await this.inFlight
    this.clearTimer()
    if (this.stopped || !this.dirty || !this.latest) return
    this.inFlight = this.send(this.latest)
    try {
      await this.inFlight
    } finally {
      this.inFlight = null
    }
  }

  private async send(doc: ProjectDoc): Promise<void> {
    this.onStatus({ state: 'saving' })
    try {
      this.revision = await this.save(doc, this.revision)
      this.saved = doc
      if (this.dirty) this.arm(0)
      else this.onStatus({ state: 'saved' })
    } catch (error) {
      if (error instanceof ConflictError) {
        this.stopped = true
        this.onStatus({ state: 'conflict' })
      } else if (error instanceof InvalidDocumentError) {
        this.onStatus({ state: 'invalid', issues: error.issues })
      } else if (worthRetrying(error)) {
        this.onStatus({ state: 'offline', message: describeError(error) })
        this.arm(this.retryMs)
      } else {
        this.onStatus({ state: 'failed', message: describeError(error) })
      }
    }
  }

  dispose(): void {
    this.stopped = true
    this.clearTimer()
  }

  private arm(ms: number): void {
    this.clearTimer()
    this.timer = setTimeout(() => void this.flush(), ms)
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }
}

/** Network errors (fetch rejects without a status), server errors, timeouts and rate limits may pass on their own. */
function worthRetrying(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true
  return error.status >= 500 || error.status === 408 || error.status === 429
}
