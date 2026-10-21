import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import {
  ApiError,
  TOKEN_STORAGE_KEY,
  answerEscalation,
  approveAction,
  buildUrl,
  getToken,
  getTurn,
  listRooms,
  listTurns,
  postTurn,
  rejectAction,
  searchRoom,
  setToken,
} from './client'
import type { TurnEvent } from './types'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
    removeItem: (k: string) => {
      map.delete(k)
    },
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function stubFetch(make: () => Response) {
  const fn = vi.fn(async (_input: string, _init?: RequestInit) => make())
  vi.stubGlobal('fetch', fn)
  return fn
}

let storage = memoryStorage()

beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('API client URLs', () => {
  it('calls only relative /room URLs', async () => {
    const fn = stubFetch(() => jsonResponse({}))
    await listRooms()
    await getTurn(5)
    await approveAction(3)
    await rejectAction(3)
    await answerEscalation('run1.e2', { option: 'continue' })
    const urls = fn.mock.calls.map((c) => c[0])
    expect(urls).toEqual([
      '/room/rooms',
      '/room/turns/5',
      '/room/actions/3/approve',
      '/room/actions/3/reject',
      '/room/inbox/run1.e2/answer',
    ])
    for (const u of urls) {
      expect(u.startsWith('/room/')).toBe(true)
      expect(u.includes('://')).toBe(false)
    }
    const answerInit = fn.mock.calls[4][1]
    expect(answerInit?.method).toBe('POST')
    expect(JSON.parse(String(answerInit?.body))).toEqual({ option: 'continue' })
    expect(fn.mock.calls[2][1]?.method).toBe('POST')
    expect(fn.mock.calls[0][1]?.method).toBe('GET')
  })

  it('encodes query params and path segments', async () => {
    const fn = stubFetch(() => jsonResponse({ hits: [] }))
    await searchRoom('a b&c', { room: 'ws-x' })
    const url = fn.mock.calls[0][0]
    expect(url.startsWith('/room/search?')).toBe(true)
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1))
    expect(params.get('q')).toBe('a b&c')
    expect(params.get('room')).toBe('ws-x')
    expect(url).toContain('q=a+b%26c')

    await searchRoom('x')
    expect(fn.mock.calls[1][0]).toBe('/room/search?q=x')

    expect(buildUrl('/rooms')).toBe('/room/rooms')
    expect(buildUrl('/rooms', { a: undefined, b: null, c: '' })).toBe('/room/rooms')

    await listTurns('ws my space', 10)
    expect(fn.mock.calls[2][0]).toBe('/room/rooms/ws%20my%20space/turns?limit=10')
  })
})

describe('API client auth', () => {
  it('sends the bearer token only when stored', async () => {
    const fn = stubFetch(() => jsonResponse({ rooms: [] }))
    await listRooms()
    const first = fn.mock.calls[0][1]
    const h1 = first?.headers as Record<string, string>
    expect(h1.Authorization).toBeUndefined()
    expect(h1['X-Gantry-UI']).toBe('1')
    expect(first?.credentials).toBe('same-origin')

    setToken('tok')
    expect(storage.map.get(TOKEN_STORAGE_KEY)).toBe('tok')
    await listRooms()
    const h2 = fn.mock.calls[1][1]?.headers as Record<string, string>
    expect(h2.Authorization).toBe('Bearer tok')
    expect(h2['X-Gantry-UI']).toBe('1')

    setToken('')
    expect(storage.map.has(TOKEN_STORAGE_KEY)).toBe(false)
    expect(getToken()).toBeNull()
  })

  it('returns null when localStorage is missing', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(getToken()).toBeNull()
  })
})

describe('API client errors', () => {
  it('surfaces JSON error bodies as ApiError', async () => {
    stubFetch(() => jsonResponse({ error: 'not proposed' }, 409))
    let caught: unknown
    try {
      await approveAction(1)
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiError)
    const err = caught as ApiError
    expect(err.status).toBe(409)
    expect(err.message).toBe('not proposed')
    expect(err.body).toEqual({ error: 'not proposed' })
  })

  it('uses HTTP status for non-JSON bodies', async () => {
    stubFetch(() => new Response('boom', { status: 500 }))
    let caught: unknown
    try {
      await listRooms()
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).message).toBe('HTTP 500')
    expect((caught as ApiError).status).toBe(500)
  })
})

describe('postTurn streaming', () => {
  const started = { turnId: 1, voice: 'lead' }
  const answer = { turnId: 2, voice: 'lead', model: 'claude:opus', content: 'Hi\nthere', proposedActionIds: [] }
  const done = { turnId: 2 }
  const text =
    `event: started\ndata: ${JSON.stringify(started)}\n\n` +
    `event: answer\ndata: ${JSON.stringify(answer)}\n\n` +
    `event: done\ndata: ${JSON.stringify(done)}\n\n`

  it('delivers events in order across split chunks', async () => {
    const cut = text.indexOf('"model"')
    const enc = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(text.slice(0, cut)))
        c.enqueue(enc.encode(text.slice(cut)))
        c.close()
      },
    })
    const fn = stubFetch(() => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }))
    const events: TurnEvent[] = []
    await postTurn('ws-x', 'hello', 'critic', (e) => events.push(e))
    expect(fn.mock.calls[0][0]).toBe('/room/rooms/ws-x/turns')
    const init = fn.mock.calls[0][1]
    expect(init?.method).toBe('POST')
    expect(init?.credentials).toBe('same-origin')
    expect(JSON.parse(String(init?.body))).toEqual({ prompt: 'hello', voice: 'critic' })
    expect(events.map((e) => e.type)).toEqual(['started', 'answer', 'done'])
    expect(events[0].data).toEqual(started)
    expect(events[1].data).toEqual(answer)
    expect(events[2].data).toEqual(done)
  })

  it('throws ApiError before any event on a JSON error', async () => {
    stubFetch(() => jsonResponse({ error: 'unknown voice "x"' }, 400))
    const onEvent = vi.fn()
    let caught: unknown
    try {
      await postTurn('general', 'hi', 'x', onEvent)
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(400)
    expect(onEvent).not.toHaveBeenCalled()
  })
})
