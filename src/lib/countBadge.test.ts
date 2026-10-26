import { describe, expect, it } from 'vitest'
import { badgeState, badgeTitle } from './countBadge'
import type { BadgeState } from './countBadge'

describe('badgeState', () => {
  it('hides 0', () => {
    expect(badgeState(0)).toEqual({ kind: 'hidden' })
  })

  it('shows a positive count', () => {
    expect(badgeState(3)).toEqual({ kind: 'count', text: '3' })
    expect(badgeState(3.7)).toEqual({ kind: 'count', text: '3' })
  })

  it('caps large counts', () => {
    expect(badgeState(150)).toEqual({ kind: 'count', text: '99+' })
    expect(badgeState(99)).toEqual({ kind: 'count', text: '99' })
  })

  it('marks missing or invalid counts as unknown', () => {
    for (const c of [undefined, null, Number.NaN, -1]) {
      expect(badgeState(c)).toEqual({ kind: 'unknown' })
    }
  })

  it('marks a failure as error even with a stale count', () => {
    expect(badgeState(5, true)).toEqual({ kind: 'error' })
    expect(badgeState(undefined, true)).toEqual({ kind: 'error' })
    expect(badgeState(0, true)).toEqual({ kind: 'error' })
  })

  it('keeps error and unknown distinct from hidden', () => {
    expect(badgeState(undefined).kind).not.toBe('hidden')
    expect(badgeState(2, true).kind).not.toBe('hidden')
    expect(badgeState(undefined).kind).not.toBe(badgeState(undefined, true).kind)
  })
})

describe('badgeTitle', () => {
  it('gives every visible state a title', () => {
    const visible: BadgeState[] = [{ kind: 'error' }, { kind: 'unknown' }, { kind: 'count', text: '4' }]
    for (const s of visible) expect(badgeTitle(s)).not.toBe('')
    expect(badgeTitle({ kind: 'count', text: '4' })).toBe('4 open')
    expect(badgeTitle({ kind: 'error' })).toBe('count failed to load')
    expect(badgeTitle({ kind: 'unknown' })).toBe('count unknown')
    expect(badgeTitle({ kind: 'hidden' })).toBe('')
  })
})
