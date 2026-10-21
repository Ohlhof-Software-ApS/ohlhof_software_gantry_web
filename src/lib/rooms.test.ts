import { describe, it, expect } from 'vitest'
import type { Room } from '../api/types'
import { orderRooms } from './rooms'

function ws(name: string): Room {
  return { id: `ws-${name}`, kind: 'workspace', workspace: name, created: '2026-01-01T00:00:00Z' }
}

const general: Room = { id: 'general', kind: 'general', workspace: '', created: '2026-01-01T00:00:00Z' }
const fallback: Room = { id: 'general', kind: 'general', workspace: '', created: '' }

describe('orderRooms', () => {
  it('puts workspace rooms first and general last', () => {
    const out = orderRooms([general, ws('a'), ws('b')])
    expect(out.map((r) => r.id)).toEqual(['ws-a', 'ws-b', 'general'])
  })

  it('keeps the workspace order', () => {
    const out = orderRooms([ws('c'), general, ws('a'), ws('b')])
    expect(out.map((r) => r.id)).toEqual(['ws-c', 'ws-a', 'ws-b', 'general'])
  })

  it('appends the fallback general only when missing', () => {
    expect(orderRooms([ws('a')], fallback)).toEqual([ws('a'), fallback])
    const out = orderRooms([general, ws('a')], fallback)
    expect(out).toEqual([ws('a'), general])
    expect(out.filter((r) => r.id === 'general')).toHaveLength(1)
  })

  it('returns only workspace rooms without general and fallback', () => {
    expect(orderRooms([ws('a')]).map((r) => r.id)).toEqual(['ws-a'])
  })

  it('removes duplicates, first wins', () => {
    const first = ws('a')
    const dup: Room = { ...ws('a'), created: 'later' }
    const out = orderRooms([first, general, dup, general])
    expect(out).toEqual([first, general])
  })

  it('gives the fallback for an empty input', () => {
    expect(orderRooms([], fallback)).toEqual([fallback])
  })

  it('does not mutate the input', () => {
    const input = [general, ws('a')]
    const copy = [...input]
    const out = orderRooms(input)
    expect(input).toEqual(copy)
    expect(out).not.toBe(input)
  })
})
