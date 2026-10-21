import { describe, it, expect } from 'vitest'
import { reduceBanner } from './errorBanner'
import type { BannerState } from './errorBanner'

describe('error banner rule', () => {
  it('sets the banner on an error', () => {
    expect(reduceBanner(null, { type: 'error', message: ' boom ' })).toEqual({ message: 'boom' })
  })

  it('clears on dismiss', () => {
    expect(reduceBanner({ message: 'boom' }, { type: 'dismiss' })).toBeNull()
  })

  it('clears on the next successful request', () => {
    expect(reduceBanner({ message: 'boom' }, { type: 'success' })).toBeNull()
  })

  it('clears on a room switch', () => {
    expect(reduceBanner({ message: 'boom' }, { type: 'roomSwitch', roomId: 'ws-x' })).toBeNull()
  })

  it('replaces the message on a second error', () => {
    expect(reduceBanner({ message: 'first' }, { type: 'error', message: 'second' })).toEqual({ message: 'second' })
  })

  it('ignores a blank error message', () => {
    expect(reduceBanner(null, { type: 'error', message: '   ' })).toBeNull()
    const existing: BannerState = { message: 'keep' }
    expect(reduceBanner(existing, { type: 'error', message: '' })).toBe(existing)
  })

  it('keeps null on success', () => {
    expect(reduceBanner(null, { type: 'success' })).toBeNull()
  })

  it('does not mutate the input', () => {
    const state = Object.freeze({ message: 'old' })
    const next = reduceBanner(state, { type: 'error', message: 'new' })
    expect(state.message).toBe('old')
    expect(next).not.toBe(state)
    expect(reduceBanner(state, { type: 'dismiss' })).toBeNull()
    expect(state).toEqual({ message: 'old' })
  })
})
