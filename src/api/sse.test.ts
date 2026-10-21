import { describe, it, expect } from 'vitest'
import { createSseParser, isTerminalEvent, parseSseFrames, toTurnEvent } from './sse'
import type { TurnEventResult } from './sse'
import type { TurnEvent } from './types'

function frame(name: string, data: unknown): string {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`
}

function events(results: TurnEventResult[]): TurnEvent[] {
  return results.map((r) => {
    if (!r.ok) throw new Error(`unexpected problem: ${r.problem}`)
    return r.event
  })
}

const samples: Record<string, unknown> = {
  started: { turnId: 10, voice: 'lead' },
  context: { items: 3, labels: ['[verbatim t9]', '[journal 2026-10-19]'], memoryTokens: 120 },
  tool: { round: 1, tool: 'read', label: '[artefact lib/a.dart:3]', truncated: false },
  warning: { message: 'proposed action run refused' },
  answer: { turnId: 11, voice: 'lead', model: 'claude:opus', content: 'Hi\nthere', proposedActionIds: [4, 5] },
  error: { message: 'boom' },
  done: { turnId: 11 },
}

const stream =
  frame('started', samples.started) +
  frame('context', samples.context) +
  frame('tool', samples.tool) +
  frame('warning', samples.warning) +
  frame('answer', samples.answer) +
  frame('done', samples.done)

describe('SSE phase parsing', () => {
  it('parses every event name to a typed event', () => {
    for (const [name, data] of Object.entries(samples)) {
      const parser = createSseParser()
      const [ev] = events(parser.push(frame(name, data)))
      expect(ev.type).toBe(name)
      expect(ev.data).toEqual(data)
    }
    const [answer] = events(createSseParser().push(frame('answer', samples.answer)))
    if (answer.type !== 'answer') throw new Error('expected answer')
    expect(answer.data.proposedActionIds).toEqual([4, 5])
    expect(answer.data.content).toBe('Hi\nthere')
    const [context] = events(createSseParser().push(frame('context', samples.context)))
    if (context.type !== 'context') throw new Error('expected context')
    expect(context.data.labels).toEqual(['[verbatim t9]', '[journal 2026-10-19]'])
  })

  it('parses a full stream in order', () => {
    const parser = createSseParser()
    const evs = events(parser.push(stream))
    expect(evs.map((e) => e.type)).toEqual(['started', 'context', 'tool', 'warning', 'answer', 'done'])
    expect(isTerminalEvent(evs[evs.length - 1])).toBe(true)
    expect(isTerminalEvent(evs[0])).toBe(false)
    expect(parser.flush()).toEqual([])
  })

  it('reassembles frames split across chunks', () => {
    const expected = events(createSseParser().push(stream))
    for (let size = 1; size <= 7; size++) {
      const parser = createSseParser()
      const results: TurnEventResult[] = []
      for (let i = 0; i < stream.length; i += size) {
        results.push(...parser.push(stream.slice(i, i + size)))
      }
      results.push(...parser.flush())
      expect(events(results)).toEqual(expected)
    }
  })

  it('accepts CRLF line endings, also split', () => {
    const expected = events(createSseParser().push(stream))
    const crlf = stream.replace(/\n/g, '\r\n')
    expect(events(createSseParser().push(crlf))).toEqual(expected)
    for (let size = 1; size <= 5; size++) {
      const parser = createSseParser()
      const results: TurnEventResult[] = []
      for (let i = 0; i < crlf.length; i += size) {
        results.push(...parser.push(crlf.slice(i, i + size)))
      }
      results.push(...parser.flush())
      expect(events(results)).toEqual(expected)
    }
  })

  it('reports malformed data without throwing and continues', () => {
    const parser = createSseParser()
    const results = parser.push('event: answer\ndata: {not json\n\n' + frame('done', samples.done))
    expect(results).toHaveLength(2)
    const bad = results[0]
    expect(bad.ok).toBe(false)
    if (bad.ok) throw new Error('expected a problem')
    expect(bad.problem.length).toBeGreaterThan(0)
    expect(bad.frame.event).toBe('answer')
    expect(results[1].ok).toBe(true)
  })

  it('rejects unknown event names and non-object data', () => {
    const unknown = toTurnEvent({ event: 'mystery', data: '{}' })
    expect(unknown.ok).toBe(false)
    if (!unknown.ok) expect(unknown.problem).toBe('unknown event mystery')
    const parser = createSseParser()
    const [arr] = parser.push('event: done\ndata: [1]\n\n')
    expect(arr.ok).toBe(false)
    expect(toTurnEvent({ event: 'done', data: 'null' }).ok).toBe(false)
    expect(toTurnEvent({ event: 'done', data: '42' }).ok).toBe(false)
  })

  it('parses an error stream', () => {
    const parser = createSseParser()
    const evs = events(
      parser.push(frame('started', samples.started) + frame('error', samples.error) + frame('done', { turnId: 10 })),
    )
    expect(evs.map((e) => e.type)).toEqual(['started', 'error', 'done'])
    const err = evs[1]
    if (err.type !== 'error') throw new Error('expected error')
    expect(err.data.message).toBe('boom')
  })

  it('ignores comment lines', () => {
    const parser = createSseParser()
    const evs = events(parser.push(': ping\n\n' + ': keep-alive\nevent: done\ndata: {"turnId":1}\n\n'))
    expect(evs).toEqual([{ type: 'done', data: { turnId: 1 } }])
  })

  it('flush returns a final frame without the trailing blank line', () => {
    const parser = createSseParser()
    expect(parser.push('event: done\ndata: {"turnId":5}')).toEqual([])
    expect(events(parser.flush())).toEqual([{ type: 'done', data: { turnId: 5 } }])
    expect(parser.flush()).toEqual([])
  })

  it('parseSseFrames joins data lines and defaults the event name', () => {
    const { frames, rest } = parseSseFrames('data: a\ndata:b\n\nevent: x\ndata: c')
    expect(frames).toEqual([{ event: 'message', data: 'a\nb' }])
    expect(rest).toBe('event: x\ndata: c')
  })
})
