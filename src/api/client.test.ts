import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import {
  ApiError,
  MAX_IMAGE_BYTES,
  TOKEN_STORAGE_KEY,
  answerEscalation,
  approveAction,
  buildTurnBody,
  buildUrl,
  checkImage,
  getToken,
  getTurn,
  isUnauthorized,
  listManualTasks,
  listRooms,
  listTurns,
  onRequestSucceeded,
  onUnauthorized,
  postTurn,
  rejectAction,
  searchRoom,
  setManualTaskState,
  setToken,
} from './client'
import type { SseFrame } from './sse'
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
  vi.stubGlobal('sessionStorage', storage)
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

describe('manual task calls', () => {
  it('lists manual tasks with GET /room/manual-tasks and no body', async () => {
    const task = { id: 4, runId: 'r1', kind: 'other', target: '', text: 'set env', state: 'open' }
    const fn = stubFetch(() => jsonResponse({ tasks: [task] }))
    const res = await listManualTasks()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn.mock.calls[0][0]).toBe('/room/manual-tasks')
    const init = fn.mock.calls[0][1]
    expect(init?.method).toBe('GET')
    expect(init?.body).toBeUndefined()
    expect(init?.credentials).toBe('same-origin')
    const headers = init?.headers as Record<string, string>
    expect(headers['X-Gantry-UI']).toBe('1')
    expect(headers['Content-Type']).toBeUndefined()
    expect(res.tasks).toEqual([task])
  })

  it('posts the state to /room/manual-tasks/id/state with body {state}', async () => {
    const task = { id: 7, runId: 'r1', kind: 'other', target: '', text: 'x', state: 'done' }
    const fn = stubFetch(() => jsonResponse({ task }))
    const res = await setManualTaskState(7, 'done')
    expect(fn.mock.calls[0][0]).toBe('/room/manual-tasks/7/state')
    const init = fn.mock.calls[0][1]
    expect(init?.method).toBe('POST')
    const headers = init?.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers['X-Gantry-UI']).toBe('1')
    expect(JSON.parse(String(init?.body))).toEqual({ state: 'done' })
    expect(res.task).toEqual(task)

    await setManualTaskState('a b', 'dismissed')
    expect(fn.mock.calls[1][0]).toBe('/room/manual-tasks/a%20b/state')
    expect(JSON.parse(String(fn.mock.calls[1][1]?.body))).toEqual({ state: 'dismissed' })
  })

  it('surfaces a failed state change as ApiError', async () => {
    stubFetch(() => jsonResponse({ error: 'unknown task' }, 404))
    let caught: unknown
    try {
      await setManualTaskState(99, 'done')
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(404)
    expect((caught as ApiError).message).toBe('unknown task')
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

  it('round-trips the trimmed token through sessionStorage', () => {
    setToken('  abc ')
    expect(storage.map.get(TOKEN_STORAGE_KEY)).toBe('abc')
    expect(getToken()).toBe('abc')
    setToken('   ')
    expect(storage.map.has(TOKEN_STORAGE_KEY)).toBe(false)
    setToken('abc')
    setToken(null)
    expect(storage.map.has(TOKEN_STORAGE_KEY)).toBe(false)
    expect(getToken()).toBeNull()
  })

  it('returns null when sessionStorage is missing', () => {
    vi.stubGlobal('sessionStorage', undefined)
    expect(getToken()).toBeNull()
  })

  it('removes the legacy localStorage token once and never returns it', async () => {
    vi.resetModules()
    const legacy = memoryStorage()
    legacy.map.set(TOKEN_STORAGE_KEY, 'old-token')
    vi.stubGlobal('localStorage', legacy)
    const mod = await import('./client')
    expect(mod.getToken()).toBeNull()
    expect(legacy.map.has(TOKEN_STORAGE_KEY)).toBe(false)
    legacy.map.set(TOKEN_STORAGE_KEY, 'again')
    expect(mod.getToken()).toBeNull()
    expect(legacy.map.get(TOKEN_STORAGE_KEY)).toBe('again')
  })
})

describe('API client signals', () => {
  it('notifies unauthorized listeners on a 401 and throws ApiError', async () => {
    stubFetch(() => jsonResponse({ error: 'unauthorized' }, 401))
    const listener = vi.fn()
    const off = onUnauthorized(listener)
    let caught: unknown
    try {
      await listRooms()
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(401)
    expect(isUnauthorized(caught)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    off()
    await listRooms().catch(() => undefined)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('notifies success listeners on ok responses', async () => {
    stubFetch(() => jsonResponse({ rooms: [] }))
    const listener = vi.fn()
    const off = onRequestSucceeded(listener)
    await listRooms()
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    await listRooms()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(isUnauthorized(new ApiError(500, 'x', null))).toBe(false)
    expect(isUnauthorized(new Error('x'))).toBe(false)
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

  it('reports invalid frames to onProblem instead of dropping them', async () => {
    const streamText =
      `event: started\ndata: ${JSON.stringify(started)}\n\n` +
      `event: answer\ndata: {not json\n\n` +
      `event: done\ndata: ${JSON.stringify(done)}\n\n`
    stubFetch(() => new Response(streamText, { status: 200, headers: { 'content-type': 'text/event-stream' } }))
    const events: TurnEvent[] = []
    const problems: { problem: string; frame: SseFrame }[] = []
    await postTurn(
      'general',
      'hi',
      'lead',
      (e) => events.push(e),
      undefined,
      (problem, frame) => problems.push({ problem, frame }),
    )
    expect(problems).toHaveLength(1)
    expect(problems[0].problem.length).toBeGreaterThan(0)
    expect(problems[0].frame.event).toBe('answer')
    expect(events.map((e) => e.type)).toEqual(['started', 'done'])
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

  it('notifies unauthorized listeners when a turn is rejected with 401', async () => {
    stubFetch(() => jsonResponse({ error: 'unauthorized' }, 401))
    const listener = vi.fn()
    const off = onUnauthorized(listener)
    await postTurn('general', 'hi', 'lead', () => undefined).catch(() => undefined)
    off()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('sends attached images in the turn body', async () => {
    const fn = stubFetch(() => new Response('', { status: 200, headers: { 'content-type': 'text/event-stream' } }))
    await postTurn('general', 'look', 'lead', () => undefined, undefined, undefined, [
      { mimeType: 'image/png', base64: 'AAAA' },
    ])
    const body = JSON.parse(String(fn.mock.calls[0][1]?.body))
    expect(body).toEqual({ prompt: 'look', voice: 'lead', images: [{ mimeType: 'image/png', data: 'AAAA' }] })
  })
})

describe('approve confirm', () => {
  it('posts the confirm body when asked', async () => {
    const fn = stubFetch(() => jsonResponse({ action: {} }))
    await approveAction(3, { confirm: true })
    expect(fn.mock.calls[0][0]).toBe('/room/actions/3/approve')
    const init = fn.mock.calls[0][1]
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ confirm: true })
  })

  it('sends no body for a plain approve', async () => {
    const fn = stubFetch(() => jsonResponse({ action: {} }))
    await approveAction(3)
    expect(fn.mock.calls[0][1]?.body).toBeUndefined()
    await approveAction(3, { confirm: false })
    expect(fn.mock.calls[1][1]?.body).toBeUndefined()
  })
})

describe('turn body and image checks', () => {
  it('omits images when there are none', () => {
    const body = buildTurnBody('hi', 'lead')
    expect(body).toEqual({ prompt: 'hi', voice: 'lead' })
    expect('images' in body).toBe(false)
    expect('images' in buildTurnBody('hi', 'lead', [])).toBe(false)
  })

  it('carries one image', () => {
    const body = buildTurnBody('hi', 'lead', [{ mimeType: 'image/png', base64: 'AAAA' }])
    expect(body.images).toEqual([{ mimeType: 'image/png', data: 'AAAA' }])
  })

  it('throws for seven images', () => {
    const seven = Array.from({ length: 7 }, () => ({ mimeType: 'image/png', base64: 'AAAA' }))
    expect(() => buildTurnBody('hi', 'lead', seven)).toThrow()
  })

  it('checks type and size', () => {
    expect(checkImage('image/gif', 1000)).not.toBeNull()
    expect(checkImage('image/png', 6 * 1024 * 1024)).not.toBeNull()
    expect(checkImage('image/webp', 1024 * 1024)).toBeNull()
    expect(checkImage('image/jpeg', MAX_IMAGE_BYTES)).toBeNull()
  })
})
