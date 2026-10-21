import { createSseParser } from './sse'
import type { SseFrame, TurnEventResult } from './sse'
import type {
  ActionResponse,
  ActionsResponse,
  AnswerRequest,
  AnswerResponse,
  CreateRoomResponse,
  DraftResponse,
  HealthResponse,
  InboxResponse,
  RoomsResponse,
  SearchResponse,
  StatusResponse,
  TurnEvent,
  TurnResponse,
  TurnsResponse,
  VoicesResponse,
} from './types'

/** The single sessionStorage key holding the bearer token (kept for this browser session only). */
export const TOKEN_STORAGE_KEY = 'gantry.room.token'

let legacyRemoved = false

// Removes a token left in localStorage by older builds; the value is never read.
function removeLegacyToken(): void {
  try {
    globalThis.localStorage?.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/** Reads the bearer token from sessionStorage; null when storage is missing, throws or holds a blank value. */
export function getToken(): string | null {
  if (!legacyRemoved) {
    legacyRemoved = true
    removeLegacyToken()
  }
  try {
    const storage = globalThis.sessionStorage
    if (!storage) return null
    const value = storage.getItem(TOKEN_STORAGE_KEY)
    if (value === null || value.trim() === '') return null
    return value.trim()
  } catch {
    return null
  }
}

/** Stores the trimmed bearer token in sessionStorage, or removes it for null or a blank value; never throws. */
export function setToken(token: string | null): void {
  try {
    const storage = globalThis.sessionStorage
    if (!storage) return
    const value = (token ?? '').trim()
    if (value === '') storage.removeItem(TOKEN_STORAGE_KEY)
    else storage.setItem(TOKEN_STORAGE_KEY, value)
  } catch {
    // Storage unavailable: the token simply is not kept.
  }
}

/** A non-ok response of the room API with its status and parsed body. */
export class ApiError extends Error {
  /** HTTP status code. */
  status: number
  /** Parsed JSON body, or the raw text when it was not JSON. */
  body: unknown

  /** Creates the error. */
  constructor(status: number, message: string, body: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

/** True for an `ApiError` with status 401. */
export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401
}

const unauthorizedListeners = new Set<() => void>()
const successListeners = new Set<() => void>()

function notify(listeners: Set<() => void>): void {
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      // Listener failures never break a request.
    }
  }
}

/** Registers a listener called on every 401 response; returns the unsubscribe function. */
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

/** Registers a listener called after every ok response; returns the unsubscribe function. */
export function onRequestSucceeded(listener: () => void): () => void {
  successListeners.add(listener)
  return () => {
    successListeners.delete(listener)
  }
}

/** Query values accepted by `buildUrl`; undefined, null and empty strings are skipped. */
export type QueryValue = string | number | undefined | null

/** Builds a relative `/room` URL from the path after `/room` and an optional query. */
export function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams()
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue
      params.append(key, String(value))
    }
  }
  const qs = params.toString()
  return `/room${path}${qs ? `?${qs}` : ''}`
}

/** Builds the request headers: always JSON accept and `X-Gantry-UI: 1`, bearer auth only with a token. */
export function buildHeaders(token: string | null, hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Gantry-UI': '1',
  }
  if (hasBody) headers['Content-Type'] = 'application/json'
  if (token && token.trim() !== '') headers.Authorization = `Bearer ${token.trim()}`
  return headers
}

function seg(value: string | number): string {
  return encodeURIComponent(String(value))
}

async function toApiError(res: Response): Promise<ApiError> {
  let text = ''
  try {
    text = await res.text()
  } catch {
    text = ''
  }
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = text
  }
  const error =
    typeof parsed === 'object' && parsed !== null ? (parsed as { error?: unknown }).error : undefined
  const message = typeof error === 'string' ? error : `HTTP ${res.status}`
  return new ApiError(res.status, message, parsed)
}

// Notifies the success listeners for an ok response; otherwise notifies on 401 and throws the ApiError.
async function checkResponse(res: Response): Promise<void> {
  if (res.ok) {
    notify(successListeners)
    return
  }
  const err = await toApiError(res)
  if (err.status === 401) notify(unauthorizedListeners)
  throw err
}

function init(method: string, body: unknown, signal?: AbortSignal): RequestInit {
  return {
    method,
    headers: buildHeaders(getToken(), body !== undefined),
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  }
}

async function request<T>(
  method: string,
  path: string,
  opts?: { query?: Record<string, QueryValue>; body?: unknown },
): Promise<T> {
  const res = await fetch(buildUrl(path, opts?.query), init(method, opts?.body))
  await checkResponse(res)
  return (await res.json()) as T
}

/** GET /room/health: whether the room store is available. */
export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('GET', '/health')
}

/** GET /room/status: the runs of the run queue. */
export function getStatus(): Promise<StatusResponse> {
  return request<StatusResponse>('GET', '/status')
}

/** GET /room/rooms: all rooms. */
export function listRooms(): Promise<RoomsResponse> {
  return request<RoomsResponse>('GET', '/rooms')
}

/** POST /room/rooms: the room of a workspace (or general), created on first use. */
export function ensureRoom(name: string): Promise<CreateRoomResponse> {
  return request<CreateRoomResponse>('POST', '/rooms', { body: { name } })
}

/** GET /room/rooms/`roomId`/turns: the newest turns, oldest first. */
export function listTurns(roomId: string, limit?: number): Promise<TurnsResponse> {
  return request<TurnsResponse>('GET', `/rooms/${seg(roomId)}/turns`, { query: { limit } })
}

/** GET /room/turns/`turnId`: one verbatim turn. */
export function getTurn(turnId: number): Promise<TurnResponse> {
  return request<TurnResponse>('GET', `/turns/${seg(turnId)}`)
}

/** GET /room/search: full-text search; without a room it spans all rooms. */
export function searchRoom(q: string, opts?: { room?: string; limit?: number }): Promise<SearchResponse> {
  return request<SearchResponse>('GET', '/search', { query: { q, room: opts?.room, limit: opts?.limit } })
}

/** GET /room/voices: the voice state of a room (server default general). */
export function getVoices(room?: string): Promise<VoicesResponse> {
  return request<VoicesResponse>('GET', '/voices', { query: { room } })
}

/** GET /room/inbox: the waiting escalations. */
export function getInbox(): Promise<InboxResponse> {
  return request<InboxResponse>('GET', '/inbox')
}

/** POST /room/inbox/`escId`/draft: asks the lead for a draft answer. */
export function draftEscalation(escId: string, room?: string): Promise<DraftResponse> {
  return request<DraftResponse>('POST', `/inbox/${seg(escId)}/draft`, {
    body: room === undefined ? {} : { room },
  })
}

/** POST /room/inbox/`escId`/answer: only proposes an answer action, never executes it. */
export function answerEscalation(escId: string, answer: AnswerRequest): Promise<AnswerResponse> {
  return request<AnswerResponse>('POST', `/inbox/${seg(escId)}/answer`, { body: answer })
}

/** GET /room/actions: actions newest first, optionally filtered by room and status. */
export function listActions(opts?: { room?: string; status?: string }): Promise<ActionsResponse> {
  return request<ActionsResponse>('GET', '/actions', { query: { room: opts?.room, status: opts?.status } })
}

/** POST /room/actions/`id`/approve: the only call that executes an action. */
export function approveAction(id: number | string): Promise<ActionResponse> {
  return request<ActionResponse>('POST', `/actions/${seg(id)}/approve`)
}

/** POST /room/actions/`id`/reject: rejects a proposed action for good. */
export function rejectAction(id: number | string): Promise<ActionResponse> {
  return request<ActionResponse>('POST', `/actions/${seg(id)}/reject`)
}

/** POST /room/rooms/`roomId`/turns: streams typed SSE events to `onEvent` in order (error and done included) and every unparsable frame to `onProblem`. */
export async function postTurn(
  roomId: string,
  prompt: string,
  voice: string,
  onEvent: (e: TurnEvent) => void,
  signal?: AbortSignal,
  onProblem?: (problem: string, frame: SseFrame) => void,
): Promise<void> {
  const res = await fetch(buildUrl(`/rooms/${seg(roomId)}/turns`), init('POST', { prompt, voice }, signal))
  await checkResponse(res)
  if (!res.body) return
  const parser = createSseParser()
  const deliver = (results: TurnEventResult[]): void => {
    for (const r of results) {
      if (r.ok) onEvent(r.event)
      else onProblem?.(r.problem, r.frame)
    }
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    deliver(parser.push(decoder.decode(value, { stream: true })))
  }
  const tail = decoder.decode()
  if (tail) deliver(parser.push(tail))
  deliver(parser.flush())
}
