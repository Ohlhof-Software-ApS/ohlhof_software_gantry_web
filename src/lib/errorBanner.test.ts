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

  it('clears a banner of one request kind on a success of an unrelated request and shows a newer error', () => {
    let state: BannerState = reduceBanner(null, { type: 'error', message: 'Rooms could not be loaded: HTTP 503' })
    expect(state).toEqual({ message: 'Rooms could not be loaded: HTTP 503' })
    // A count poll (GET /room/inbox) succeeds: the client notifies onRequestSucceeded and App dispatches success.
    state = reduceBanner(state, { type: 'success' })
    expect(state).toBeNull()
    state = reduceBanner(state, { type: 'error', message: 'Message not sent: HTTP 400' })
    expect(state).toEqual({ message: 'Message not sent: HTTP 400' })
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
