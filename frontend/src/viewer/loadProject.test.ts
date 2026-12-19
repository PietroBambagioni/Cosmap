import { describe, expect, it } from 'vitest'
import { testDoc } from '../model/testDoc'
import { readEmbeddedProject } from './loadProject'

describe('readEmbeddedProject', () => {
  it('accepts a project document', () => {
    const doc = testDoc()
    expect(readEmbeddedProject(JSON.stringify(doc))).toEqual({ ok: true, doc })
  })

  it('rejects an unfilled template, broken JSON and foreign data', () => {
    for (const text of ['__PLACEHOLDER__', '{"schemaVersion": 1', 'null', '[]', JSON.stringify({ ...testDoc(), schemaVersion: 7 }), JSON.stringify({ ...testDoc(), rootMapId: 'nope' }), null]) {
      expect(readEmbeddedProject(text).ok).toBe(false)
    }
  })
})
