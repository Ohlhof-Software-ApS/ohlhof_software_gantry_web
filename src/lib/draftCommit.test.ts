import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DRAFT_COMMIT_IDLE_MS, createDraftCommitter, createRoomDraftCommitter, shouldCommit } from './draftCommit'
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

function fakeTimers() {
  const pending = new Map<number, () => void>()
  let seq = 0
  const timers: TimerApi = {
    setTimeout(fn) {
      const id = ++seq
      pending.set(id, fn)
      return id
    },
    clearTimeout(handle) {
      pending.delete(handle as number)
    },
  }
  const fireAll = () => {
    for (const [id, fn] of [...pending.entries()]) {
      pending.delete(id)
      fn()
    }
  }
  return { timers, fireAll, pending }
}

describe('createRoomDraftCommitter', () => {
  it('commits text changed within the idle delay to the previous room with reason roomSwitch', () => {
    const t = fakeTimers()
    const commit = vi.fn()
    const c = createRoomDraftCommitter({ roomId: 'ws-a', initial: '', commit, timers: t.timers })
    c.change('hello')
    c.switchRoom('ws-b', 'other')
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith('ws-a', 'hello', 'roomSwitch')
    expect(c.roomId).toBe('ws-b')
    expect(c.current()).toBe('other')
  })

  it('never fires an idle commit scheduled before the switch', () => {
    const t = fakeTimers()
    const commit = vi.fn()
    const c = createRoomDraftCommitter({ roomId: 'ws-a', initial: '', commit, timers: t.timers })
    c.change('hello')
    c.switchRoom('ws-b', 'other')
    t.fireAll()
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit.mock.calls.some((call) => call[0] === 'ws-b')).toBe(false)
  })

  it('commits later typing to the new room on idle', () => {
    const t = fakeTimers()
    const commit = vi.fn()
    const c = createRoomDraftCommitter({ roomId: 'ws-a', initial: '', commit, timers: t.timers })
    c.change('hello')
    c.switchRoom('ws-b', 'other')
    c.change('x')
    t.fireAll()
    expect(commit).toHaveBeenLastCalledWith('ws-b', 'x', 'idle')
    expect(commit).toHaveBeenCalledTimes(2)
  })

  it('commits nothing when switching without pending changes, and a switch to the same room is a no-op', () => {
    const t = fakeTimers()
    const commit = vi.fn()
    const c = createRoomDraftCommitter({ roomId: 'ws-a', initial: 'kept', commit, timers: t.timers })
    c.switchRoom('ws-b', '')
    expect(commit).not.toHaveBeenCalled()
    c.change('y')
    c.switchRoom('ws-b', 'ignored')
    expect(commit).not.toHaveBeenCalled()
    expect(c.current()).toBe('y')
    t.fireAll()
    expect(commit).toHaveBeenCalledWith('ws-b', 'y', 'idle')
  })

  it('flush commits for the current room and returns the text', () => {
    const t = fakeTimers()
    const commit = vi.fn()
    const c = createRoomDraftCommitter({ roomId: 'ws-a', initial: '', commit, timers: t.timers })
    c.change('go')
    expect(c.flush('send')).toBe('go')
    expect(commit).toHaveBeenCalledWith('ws-a', 'go', 'send')
    c.change('more')
    c.dispose()
    t.fireAll()
    expect(commit).toHaveBeenCalledTimes(1)
  })
})
