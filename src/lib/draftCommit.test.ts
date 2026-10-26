import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DRAFT_COMMIT_IDLE_MS, createDraftCommitter, shouldCommit } from './draftCommit'
import type { TimerApi } from './draftCommit'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function make(initial = '') {
  const commit = vi.fn()
  const c = createDraftCommitter({ initial, commit })
  return { c, commit }
}

describe('idle commit', () => {
  it('does not commit synchronously on change', () => {
    const { c, commit } = make()
    c.change('abc')
    expect(commit).not.toHaveBeenCalled()
    expect(c.current()).toBe('abc')
  })

  it('commits once after the idle delay', () => {
    const { c, commit } = make()
    expect(DRAFT_COMMIT_IDLE_MS).toBe(300)
    c.change('abc')
    vi.advanceTimersByTime(299)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith('abc', 'idle')
    expect(c.lastCommitted()).toBe('abc')
  })

  it('restarts the timer on rapid changes and commits only the last text', () => {
    const { c, commit } = make()
    c.change('a')
    vi.advanceTimersByTime(200)
    c.change('ab')
    vi.advanceTimersByTime(200)
    c.change('abc')
    vi.advanceTimersByTime(299)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith('abc', 'idle')
    vi.advanceTimersByTime(1000)
    expect(commit).toHaveBeenCalledTimes(1)
  })
})

describe('flush', () => {
  for (const reason of ['blur', 'roomSwitch', 'send'] as const) {
    it(`commits immediately on ${reason} and cancels the idle timer`, () => {
      const { c, commit } = make()
      c.change('hi')
      expect(c.flush(reason)).toBe('hi')
      expect(commit).toHaveBeenCalledTimes(1)
      expect(commit).toHaveBeenCalledWith('hi', reason)
      vi.advanceTimersByTime(1000)
      expect(commit).toHaveBeenCalledTimes(1)
    })
  }

  it('does not commit when the text equals the initial committed text', () => {
    const { c, commit } = make('x')
    c.change('x')
    vi.advanceTimersByTime(300)
    c.flush('blur')
    expect(commit).not.toHaveBeenCalled()
  })

  it('does not commit after typing and reverting to the committed value', () => {
    const { c, commit } = make('x')
    c.change('xy')
    c.change('x')
    vi.advanceTimersByTime(300)
    expect(commit).not.toHaveBeenCalled()
    c.flush('roomSwitch')
    expect(commit).not.toHaveBeenCalled()
  })

  it('a second flush without change is a no-op', () => {
    const { c, commit } = make()
    c.change('a')
    c.flush('roomSwitch')
    expect(c.flush('roomSwitch')).toBe('a')
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('send returns the current text, not a stale committed one', () => {
    const { c, commit } = make()
    c.change('hello')
    vi.advanceTimersByTime(100)
    c.change('hello world')
    expect(c.flush('send')).toBe('hello world')
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith('hello world', 'send')
    expect(c.lastCommitted()).toBe('hello world')
  })

  it('flush on unmount after an idle commit only commits new typing', () => {
    const { c, commit } = make()
    c.change('a')
    vi.advanceTimersByTime(300)
    c.change('ab')
    expect(c.flush('roomSwitch')).toBe('ab')
    expect(commit).toHaveBeenNthCalledWith(1, 'a', 'idle')
    expect(commit).toHaveBeenNthCalledWith(2, 'ab', 'roomSwitch')
  })
})

describe('external', () => {
  it('returns null for an echo of our own commit', () => {
    const { c } = make()
    c.change('abc')
    c.flush('blur')
    expect(c.external('abc')).toBeNull()
    expect(c.current()).toBe('abc')
  })

  it('applies an external clear and cancels the pending timer', () => {
    const { c, commit } = make()
    c.change('typed')
    c.flush('send')
    c.change('more')
    expect(c.external('')).toBe('')
    expect(c.current()).toBe('')
    expect(c.lastCommitted()).toBe('')
    vi.advanceTimersByTime(1000)
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('applies an external restore', () => {
    const { c } = make()
    c.change('prompt')
    c.flush('send')
    expect(c.external('')).toBe('')
    expect(c.external('prompt')).toBe('prompt')
    expect(c.current()).toBe('prompt')
  })

  it('cancel clears the timer without committing', () => {
    const { c, commit } = make()
    c.change('x')
    c.cancel()
    vi.advanceTimersByTime(1000)
    expect(commit).not.toHaveBeenCalled()
  })
})

describe('resync', () => {
  it('returns null for an echo of our own commit', () => {
    const { c } = make()
    c.change('abc')
    c.flush('blur')
    expect(c.resync('abc')).toBeNull()
    expect(c.current()).toBe('abc')
  })

  it('adopts the send clear and a later failure restore', () => {
    const { c, commit } = make()
    c.change('prompt')
    expect(c.flush('send')).toBe('prompt')
    expect(c.resync('')).toBe('')
    expect(c.current()).toBe('')
    expect(c.resync('prompt')).toBe('prompt')
    expect(c.current()).toBe('prompt')
    expect(c.lastCommitted()).toBe('prompt')
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('keeps uncommitted local typing and its pending idle commit', () => {
    const { c, commit } = make()
    c.change('typing')
    expect(c.resync('outside')).toBeNull()
    expect(c.current()).toBe('typing')
    expect(c.lastCommitted()).toBe('')
    vi.advanceTimersByTime(300)
    expect(commit).toHaveBeenCalledWith('typing', 'idle')
  })

  it('adopts an outside change when nothing is pending', () => {
    const { c, commit } = make('a')
    expect(c.resync('b')).toBe('b')
    expect(c.current()).toBe('b')
    expect(c.flush('blur')).toBe('b')
    expect(commit).not.toHaveBeenCalled()
  })
})

describe('shouldCommit', () => {
  it('compares exactly', () => {
    expect(shouldCommit('a', 'a')).toBe(false)
    expect(shouldCommit('', '')).toBe(false)
    expect(shouldCommit('a', 'b')).toBe(true)
    expect(shouldCommit('a ', 'a')).toBe(true)
    expect(shouldCommit('', 'a')).toBe(true)
  })
})

describe('injected timers', () => {
  it('uses the injected TimerApi with idleMs', () => {
    const pending = new Map<number, { fn: () => void; ms: number }>()
    const delays: number[] = []
    let seq = 0
    const timers: TimerApi = {
      setTimeout(fn, ms) {
        const id = ++seq
        pending.set(id, { fn, ms })
        delays.push(ms)
        return id
      },
      clearTimeout(handle) {
        pending.delete(handle as number)
      },
    }
    const commit = vi.fn()
    const c = createDraftCommitter({ initial: '', commit, idleMs: 42, timers })
    c.change('a')
    c.change('ab')
    expect(delays).toEqual([42, 42])
    expect(pending.size).toBe(1)
    for (const e of [...pending.values()]) e.fn()
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith('ab', 'idle')
  })
})
