import { describe, it, expect } from 'vitest'
import { allowedButtons, displayState, isTerminal, showsOutput, statusText } from './actionState'
import type { ActionDisplayState, ActionLike } from './actionState'

function make(partial: Partial<ActionLike> = {}): ActionLike {
  return { status: 'proposed', exitCode: null, error: '', outputTail: '', ...partial }
}

const ALL: ActionDisplayState[] = ['proposed', 'approved', 'executed', 'failed', 'rejected', 'unknown']

describe('action buttons', () => {
  it('offers approve and reject only for proposed', () => {
    expect(allowedButtons(make())).toEqual(['approve', 'reject'])
  })

  it('offers nothing while a request is pending', () => {
    expect(allowedButtons(make(), true)).toEqual([])
  })

  it('offers nothing for other states', () => {
    for (const status of ['approved', 'executed', 'failed', 'rejected', 'weird']) {
      expect(allowedButtons(make({ status }))).toEqual([])
    }
  })
})

describe('result mapping', () => {
  it('maps executed with exit 0 to executed', () => {
    expect(displayState(make({ status: 'executed', exitCode: 0 }))).toBe('executed')
    expect(statusText(make({ status: 'executed', exitCode: 0 }))).toBe('executed')
  })

  it('shows a non-zero exit as failed', () => {
    const a = make({ status: 'executed', exitCode: 2 })
    expect(displayState(a)).toBe('failed')
    expect(statusText(a)).toBe('failed (exit 2)')
  })

  it('shows an error as failed', () => {
    const a = make({ status: 'executed', exitCode: null, error: 'boom' })
    expect(displayState(a)).toBe('failed')
    expect(statusText(a)).toBe('failed: boom')
    expect(displayState(make({ status: 'approved', error: 'x' }))).toBe('failed')
    expect(displayState(make({ status: 'approved', error: null }))).toBe('approved')
  })

  it('accepts a server failed status', () => {
    expect(displayState(make({ status: 'failed' }))).toBe('failed')
  })

  it('maps rejected and unknown', () => {
    expect(displayState(make({ status: 'rejected' }))).toBe('rejected')
    expect(displayState(make({ status: 'weird' }))).toBe('unknown')
  })

  it('maps executed without exit code to executed', () => {
    expect(displayState(make({ status: 'executed', exitCode: null }))).toBe('executed')
  })
})

describe('terminal states', () => {
  it('marks executed, failed and rejected as terminal', () => {
    expect(isTerminal('executed')).toBe(true)
    expect(isTerminal('failed')).toBe(true)
    expect(isTerminal('rejected')).toBe(true)
    expect(isTerminal('proposed')).toBe(false)
    expect(isTerminal('approved')).toBe(false)
    expect(isTerminal('unknown')).toBe(false)
  })

  it('offers no buttons in terminal states', () => {
    const samples = [
      make({ status: 'executed', exitCode: 0 }),
      make({ status: 'executed', exitCode: 1 }),
      make({ status: 'failed' }),
      make({ status: 'rejected' }),
    ]
    for (const a of samples) {
      expect(isTerminal(displayState(a))).toBe(true)
      expect(allowedButtons(a)).toEqual([])
    }
  })

  it('shows output only after execution', () => {
    for (const s of ALL) {
      expect(showsOutput(s)).toBe(s === 'executed' || s === 'failed')
    }
  })
})
