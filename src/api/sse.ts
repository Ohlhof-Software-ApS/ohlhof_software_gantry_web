import { TURN_EVENT_NAMES } from './types'
import type { TurnEvent } from './types'

/** One raw server-sent event frame. */
export interface SseFrame {
  event: string
  data: string
}

/** The outcome of mapping a frame to a typed turn event. */
export type TurnEventResult = { ok: true; event: TurnEvent } | { ok: false; problem: string; frame: SseFrame }

/** An incremental parser of decoded SSE text into turn events. */
export interface TurnEventParser {
  push(chunk: string): TurnEventResult[]
  flush(): TurnEventResult[]
}

function parseFrame(block: string): SseFrame | null {
  let event = 'message'
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) continue
    const idx = line.indexOf(':')
    const field = idx < 0 ? line : line.slice(0, idx)
    let value = idx < 0 ? '' : line.slice(idx + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value === '' ? 'message' : value
    else if (field === 'data') data.push(value)
  }
  if (data.length === 0) return null
  return { event, data: data.join('\n') }
}

/** Splits a buffer into complete frames plus the incomplete rest (pure). */
export function parseSseFrames(buffer: string): { frames: SseFrame[]; rest: string } {
  let raw = buffer
  let heldCr = ''
  if (raw.endsWith('\r')) {
    raw = raw.slice(0, -1)
    heldCr = '\r'
  }
  const text = raw.replace(/\r\n|\r/g, '\n')
  const parts = text.split('\n\n')
  const rest = (parts.pop() ?? '') + heldCr
  const frames: SseFrame[] = []
  for (const part of parts) {
    const frame = parseFrame(part)
    if (frame) frames.push(frame)
  }
  return { frames, rest }
}

/** Maps a frame to a typed turn event; never throws. */
export function toTurnEvent(frame: SseFrame): TurnEventResult {
  const names: readonly string[] = TURN_EVENT_NAMES
  if (!names.includes(frame.event)) {
    return { ok: false, problem: `unknown event ${frame.event}`, frame }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(frame.data)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    return { ok: false, problem: `invalid JSON in ${frame.event} event: ${reason}`, frame }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, problem: `${frame.event} event data is not a JSON object`, frame }
  }
  return { ok: true, event: { type: frame.event, data: parsed } as unknown as TurnEvent }
}

/** Creates an incremental parser that tolerates frames split across chunks. */
export function createSseParser(): TurnEventParser {
  let rest = ''
  return {
    push(chunk: string): TurnEventResult[] {
      const result = parseSseFrames(rest + chunk)
      rest = result.rest
      return result.frames.map((f) => toTurnEvent(f))
    },
    flush(): TurnEventResult[] {
      const result = parseSseFrames(rest + '\n\n')
      rest = ''
      return result.frames.map((f) => toTurnEvent(f))
    },
  }
}

/** True for the event that ends a turn stream. */
export function isTerminalEvent(event: TurnEvent): boolean {
  return event.type === 'done'
}
