import { describe, expect, it } from 'vitest'
import { emptyRoomChat, initialRoomChats, isStreaming, reduceRoomChats, roomChat } from './roomState'
import type { RoomChatsEvent, RoomChatsState } from './roomState'

type Card = { text: string }

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v)
  }
  return value
}

function run(state: RoomChatsState<Card>, ...events: RoomChatsEvent<Card>[]): RoomChatsState<Card> {
  return events.reduce((s, e) => reduceRoomChats(deepFreeze(s), e), state)
}

const append = (t: string) => (c: Card): Card => ({ text: c.text + t })

function streamingA(): RoomChatsState<Card> {
  return run(
    initialRoomChats<Card>('A'),
    { type: 'streamStart', roomId: 'A', streamId: 's1', card: { text: '' } },
    { type: 'setDraft', roomId: 'A', text: 'next question' },
  )
}

describe('room switch isolation', () => {
  it('switching away and back keeps the draft, card and stream of A', () => {
    const before = streamingA()
    const a = before.rooms.A
    const after = run(
      before,
      { type: 'selectRoom', roomId: 'B' },
      { type: 'setDraft', roomId: 'B', text: 'b draft' },
      { type: 'selectRoom', roomId: 'A' },
    )
    expect(after.selectedRoomId).toBe('A')
    expect(after.rooms.A).toBe(a)
    expect(after.rooms.A).toEqual({ ...emptyRoomChat<Card>(), draft: 'next question', card: { text: '' }, streamId: 's1' })
    expect(after.rooms.B.draft).toBe('b draft')
    expect(after.rooms.B.streamId).toBeNull()
  })

  it('selectRoom changes only the selected id and keeps the rooms reference', () => {
    const s = streamingA()
    const next = reduceRoomChats(s, { type: 'selectRoom', roomId: 'B' })
    expect(next.selectedRoomId).toBe('B')
    expect(next.rooms).toBe(s.rooms)
    expect(reduceRoomChats(next, { type: 'selectRoom', roomId: 'B' })).toBe(next)
  })
})

describe('stream routing', () => {
  it('a stream event for A lands in A while B is selected', () => {
    const s = run(streamingA(), { type: 'selectRoom', roomId: 'B' })
    const next = run(s, { type: 'streamUpdate', roomId: 'A', streamId: 's1', update: append('hello') })
    expect(next.rooms.A.card).toEqual({ text: 'hello' })
    expect(next.rooms.B).toBeUndefined()
  })

  it('an event tagged B carrying the stream id of A does not change B', () => {
    const s = run(streamingA(), { type: 'setDraft', roomId: 'B', text: 'b' })
    const next = run(s, { type: 'streamUpdate', roomId: 'B', streamId: 's1', update: append('x') })
    expect(next).toBe(s)
    expect(next.rooms.B.card).toBeNull()
  })

  it('ignores a stale stream after a new streamStart', () => {
    const s = run(
      streamingA(),
      { type: 'streamEnd', roomId: 'A', streamId: 's1', keepCard: false },
      { type: 'streamStart', roomId: 'A', streamId: 's2', card: { text: 'new' } },
    )
    const next = run(s, { type: 'streamUpdate', roomId: 'A', streamId: 's1', update: append('old') })
    expect(next).toBe(s)
    const ended = run(s, { type: 'streamEnd', roomId: 'A', streamId: 's1', keepCard: false })
    expect(ended).toBe(s)
    expect(isStreaming(ended, 'A')).toBe(true)
  })

  it('streamEnd clears or keeps the card', () => {
    const kept = run(streamingA(), { type: 'streamEnd', roomId: 'A', streamId: 's1', keepCard: true })
    expect(kept.rooms.A.streamId).toBeNull()
    expect(kept.rooms.A.card).toEqual({ text: '' })
    const cleared = run(streamingA(), { type: 'streamEnd', roomId: 'A', streamId: 's1', keepCard: false })
    expect(cleared.rooms.A.card).toBeNull()
    expect(isStreaming(cleared, 'A')).toBe(false)
  })

  it('streamEnd for A while B is selected leaves B alone', () => {
    const s = run(
      streamingA(),
      { type: 'selectRoom', roomId: 'B' },
      { type: 'setDraft', roomId: 'B', text: 'b draft' },
      { type: 'streamStart', roomId: 'B', streamId: 'b1', card: { text: 'b' } },
      { type: 'setDraft', roomId: 'B', text: 'b draft 2' },
    )
    const b = s.rooms.B
    const next = run(s, { type: 'streamEnd', roomId: 'A', streamId: 's1', keepCard: false })
    expect(next.rooms.B).toBe(b)
    expect(next.rooms.B.streamId).toBe('b1')
    expect(next.rooms.B.draft).toBe('b draft 2')
    expect(next.selectedRoomId).toBe('B')
  })

  it('streamStart clears the draft of its room only', () => {
    const s = run(
      initialRoomChats<Card>('A'),
      { type: 'setDraft', roomId: 'A', text: 'a' },
      { type: 'setDraft', roomId: 'B', text: 'b' },
      { type: 'streamStart', roomId: 'A', streamId: 's', card: { text: '' } },
    )
    expect(s.rooms.A.draft).toBe('')
    expect(s.rooms.B.draft).toBe('b')
  })
})

describe('room scoped events', () => {
  it('setDraft for B does not change A', () => {
    const s = streamingA()
    const next = run(s, { type: 'setDraft', roomId: 'B', text: 'x' })
    expect(next.rooms.A).toBe(s.rooms.A)
  })

  it('dismissCard keeps the stream id; saveScroll and setVoice store their values', () => {
    const s = run(
      streamingA(),
      { type: 'dismissCard', roomId: 'A' },
      { type: 'saveScroll', roomId: 'A', scrollTop: 240, atBottom: false },
      { type: 'setVoice', roomId: 'A', voice: 'critic' },
    )
    expect(s.rooms.A.card).toBeNull()
    expect(s.rooms.A.streamId).toBe('s1')
    expect(s.rooms.A.scrollTop).toBe(240)
    expect(s.rooms.A.atBottom).toBe(false)
    expect(s.rooms.A.voice).toBe('critic')
    expect(run(s, { type: 'setVoice', roomId: 'A', voice: 'critic' })).toBe(s)
  })

  it('never mutates the input state', () => {
    const s = streamingA()
    const clone = structuredClone(s)
    deepFreeze(s)
    reduceRoomChats(s, { type: 'setDraft', roomId: 'A', text: 'changed' })
    reduceRoomChats(s, { type: 'streamUpdate', roomId: 'A', streamId: 's1', update: append('x') })
    reduceRoomChats(s, { type: 'selectRoom', roomId: 'Z' })
    expect(s).toEqual(clone)
  })
})

describe('helpers', () => {
  it('roomChat returns defaults for unknown rooms without adding them', () => {
    const s = initialRoomChats<Card>('A')
    expect(roomChat(s, 'nope')).toEqual(emptyRoomChat())
    expect(s.rooms).toEqual({})
    expect(isStreaming(s, 'nope')).toBe(false)
  })

  it('initialRoomChats seeds drafts and voices', () => {
    const s = initialRoomChats<Card>('A', { A: { draft: 'hi', voice: 'ux' }, B: { voice: null } })
    expect(s.selectedRoomId).toBe('A')
    expect(s.rooms.A).toEqual({ ...emptyRoomChat<Card>(), draft: 'hi', voice: 'ux' })
    expect(s.rooms.B).toEqual(emptyRoomChat())
  })
})
