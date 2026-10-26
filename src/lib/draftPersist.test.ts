import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DRAFT_PERSIST_DELAY_MS, createDraftPersister } from './draftPersist'
import type { TimerApi } from './draftCommit'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function make() {
  const write = vi.fn()
  const p = createDraftPersister({ write })
  return { p, write }
}

describe('draft persister', () => {
  it('never writes synchronously and writes after the delay', () => {
    const { p, write } = make()
    p.schedule('a', 'x')
    expect(write).not.toHaveBeenCalled()
    vi.advanceTimersByTime(DRAFT_PERSIST_DELAY_MS - 1)
    expect(write).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', 'x')
  })

  it('writes once per room with the latest text', () => {
    const { p, write } = make()
    for (const t of ['h', 'he', 'hel', 'hell', 'hello']) {
      p.schedule('a', t)
      vi.advanceTimersByTime(100)
    }
    vi.advanceTimersByTime(DRAFT_PERSIST_DELAY_MS)
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', 'hello')
  })

  it('keeps independent timers per room', () => {
    const { p, write } = make()
    p.schedule('a', 'one')
    vi.advanceTimersByTime(200)
    p.schedule('b', 'two')
    vi.advanceTimersByTime(300)
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', 'one')
    vi.advanceTimersByTime(200)
    expect(write).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenLastCalledWith('b', 'two')
  })

  it('flush writes every pending room at once', () => {
    const { p, write } = make()
    p.schedule('a', 'one')
    p.schedule('b', 'two')
    p.flush()
    expect(write).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenCalledWith('a', 'one')
    expect(write).toHaveBeenCalledWith('b', 'two')
    expect(p.pendingRooms()).toEqual([])
    vi.advanceTimersByTime(DRAFT_PERSIST_DELAY_MS * 2)
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('flush with a room writes only that room', () => {
    const { p, write } = make()
    p.schedule('a', 'one')
    p.schedule('b', 'two')
    p.flush('a')
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', 'one')
    expect(p.pendingRooms()).toEqual(['b'])
  })

  it('cancel never writes', () => {
    const { p, write } = make()
    p.schedule('a', 'one')
    p.cancel('a')
    vi.advanceTimersByTime(DRAFT_PERSIST_DELAY_MS * 2)
    p.flush()
    expect(write).not.toHaveBeenCalled()
  })

  it('persistNow after a pending write never re-persists the old text', () => {
    const { p, write } = make()
    p.schedule('a', 'old')
    p.persistNow('a', '')
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', '')
    vi.advanceTimersByTime(DRAFT_PERSIST_DELAY_MS * 2)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('ignores empty room ids', () => {
    const { p, write } = make()
    p.schedule('', 'x')
    p.persistNow('', 'x')
    vi.advanceTimersByTime(DRAFT_PERSIST_DELAY_MS * 2)
    expect(write).not.toHaveBeenCalled()
    expect(p.pendingRooms()).toEqual([])
  })

  it('uses an injected TimerApi', () => {
    const pending = new Map<number, { fn: () => void; ms: number }>()
    let seq = 0
    const timers: TimerApi = {
      setTimeout(fn, ms) {
        const id = ++seq
        pending.set(id, { fn, ms })
        return id
      },
      clearTimeout(handle) {
        pending.delete(handle as number)
      },
    }
    const write = vi.fn()
    const p = createDraftPersister({ write, delayMs: 7, timers })
    p.schedule('a', 'one')
    p.schedule('a', 'two')
    expect(pending.size).toBe(1)
    const [entry] = [...pending.values()]
    expect(entry.ms).toBe(7)
    entry.fn()
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', 'two')
    expect(p.pendingRooms()).toEqual([])
  })
})
