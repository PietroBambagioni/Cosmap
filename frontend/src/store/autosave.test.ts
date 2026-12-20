import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, ConflictError, InvalidDocumentError } from '../api/client'
import type { ProjectDoc } from '../model/types'
import { Autosaver, type SaveStatus } from './autosave'

const doc = (name: string) => ({ name }) as unknown as ProjectDoc

function setup(save: (doc: ProjectDoc, base: number) => Promise<number>) {
  const statuses: SaveStatus['state'][] = []
  const saver = new Autosaver({
    revision: 3,
    save,
    onStatus: (s) => statuses.push(s.state),
    delayMs: 100,
    retryMs: 1000,
  })
  saver.baseline(doc('loaded'))
  return { saver, statuses }
}

describe('Autosaver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('debounces edits and saves only the latest document', async () => {
    const save = vi.fn(async (_doc: ProjectDoc, base: number) => base + 1)
    const { saver, statuses } = setup(save)
    saver.schedule(doc('a'))
    saver.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(100)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0]?.[0]).toEqual(doc('b'))
    expect(save.mock.calls[0]?.[1]).toBe(3)
    expect(statuses.at(-1)).toBe('saved')
    expect(saver.dirty).toBe(false)
  })

  it('saves again with the new revision when edited during a save', async () => {
    let resolve: (rev: number) => void = () => {}
    const save = vi.fn(
      (_doc: ProjectDoc, base: number) =>
        new Promise<number>((r) => {
          resolve = () => r(base + 1)
        }),
    )
    const { saver } = setup(save)
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    saver.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(100) // the second flush waits for the first
    resolve(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1]?.[1]).toBe(4)
    resolve(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(saver.dirty).toBe(false)
  })

  it('a flush during a save waits for it, then saves the edits made meanwhile', async () => {
    let resolve: (rev: number) => void = () => {}
    const save = vi.fn(
      (_doc: ProjectDoc, base: number) =>
        new Promise<number>((r) => {
          resolve = () => r(base + 1)
        }),
    )
    const { saver } = setup(save)
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    saver.schedule(doc('b'))
    // what closing the project does (store/project.ts): flush, then dispose
    const closed = saver.flush().finally(() => saver.dispose())
    resolve(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(save.mock.calls.map((call) => call[0])).toEqual([doc('a'), doc('b')])
    resolve(0)
    await closed
    expect(saver.dirty).toBe(false)
  })

  it('stops after a conflict', async () => {
    const save = vi.fn(async () => {
      throw new ConflictError({ detail: 'x', currentRevision: 9 })
    })
    const { saver, statuses } = setup(save)
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    expect(statuses.at(-1)).toBe('conflict')
    saver.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('retries after a network failure', async () => {
    const save = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(4)
    const { saver, statuses } = setup(save)
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    expect(statuses.at(-1)).toBe('offline')
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(statuses.at(-1)).toBe('saved')
  })

  it.each([500, 503, 408, 429])('retries after HTTP %i', async (status) => {
    const save = vi.fn().mockRejectedValueOnce(new ApiError(status, 'x')).mockResolvedValue(4)
    const { saver, statuses } = setup(save)
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    expect(statuses.at(-1)).toBe('offline')
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(statuses.at(-1)).toBe('saved')
  })

  it('stops retrying on other client errors, says what went wrong, and tries again on the next edit', async () => {
    const save = vi.fn().mockRejectedValueOnce(new ApiError(404, "project 'p' not found")).mockResolvedValue(4)
    const reported: SaveStatus[] = []
    const saver = new Autosaver({ revision: 3, save, onStatus: (s) => reported.push(s), delayMs: 100, retryMs: 1000 })
    saver.baseline(doc('loaded'))
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    expect(reported.at(-1)).toEqual({ state: 'failed', message: 'project not found on the server' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saver.dirty).toBe(true)
    saver.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(100)
    expect(save).toHaveBeenCalledTimes(2)
    expect(reported.at(-1)).toEqual({ state: 'saved' })
  })

  it('reports an invalid document and retries on the next edit only', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new InvalidDocumentError({ detail: [{ loc: ['a'], msg: 'bad', type: 'x' }] }))
      .mockResolvedValue(4)
    const { saver, statuses } = setup(save)
    saver.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(100)
    expect(statuses.at(-1)).toBe('invalid')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).toHaveBeenCalledTimes(1)
    saver.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(100)
    expect(statuses.at(-1)).toBe('saved')
  })

  it('does nothing for the baseline document', async () => {
    const save = vi.fn(async () => 4)
    const { saver } = setup(save)
    await saver.flush()
    expect(save).not.toHaveBeenCalled()
  })
})
