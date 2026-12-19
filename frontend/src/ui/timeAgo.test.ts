import { describe, expect, it } from 'vitest'
import { timeAgo } from './timeAgo'

describe('timeAgo', () => {
  const now = new Date('2026-12-18T12:00:00Z')
  const ago = (seconds: number) => timeAgo(new Date(now.getTime() - seconds * 1000), now)

  it('reads like speech', () => {
    expect(ago(20)).toBe('just now')
    expect(ago(3 * 60)).toBe('3 minutes ago')
    expect(ago(2 * 3600)).toBe('2 hours ago')
    expect(ago(30 * 3600)).toBe('yesterday')
    expect(ago(10 * 86400)).toBe('last week')
    expect(ago(400 * 86400)).toBe('last year')
  })

  it('treats a clock slightly ahead as now', () => {
    expect(ago(-5)).toBe('just now')
  })
})
