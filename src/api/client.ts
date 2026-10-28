import { createSseParser } from './sse'
import type { SseFrame, TurnEventResult } from './sse'
import type {
  ActionResponse,
  ActionsResponse,
  AnswerRequest,
  AnswerResponse,
  ApproveRequest,
  CreateRoomResponse,
  DraftResponse,
  HealthResponse,
  InboxResponse,
  ManualTaskState,
  ManualTaskStateResponse,
  ManualTasksResponse,
  PostTurnRequest,
  RoomsResponse,
  RunDetailResponse,
  SearchResponse,
  SpendGroup,
  SpendItemsResponse,
  SpendResponse,
  StatusResponse,
  TurnEvent,
  TurnImageInput,
  TurnResponse,
  TurnsResponse,
  VersionResponse,
  VoicesResponse,
} from './types'
import { spendItemsQuery, spendQuery } from '../lib/spend'

/** The single sessionStorage key holding the bearer token (kept for this browser session only). */
export const TOKEN_STORAGE_KEY = 'gantry.room.token'

/** The image mime types a turn may carry. */
export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

/** Maximum size of one image attachment in bytes (5 MB). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

/** Maximum number of images attached to one turn. */
export const MAX_IMAGES_PER_TURN = 6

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

/** Null when an image of `mimeType` and `sizeBytes` may be attached, otherwise the reason it is refused. */
export function checkImage(mimeType: string, sizeBytes: number): string | null {
  const allowed: readonly string[] = ALLOWED_IMAGE_TYPES
  if (!allowed.includes(mimeType)) {
    return `unsupported type ${mimeType || '(unknown)'} (allowed: PNG, JPEG, WebP)`
  }
  if (sizeBytes > MAX_IMAGE_BYTES) return 'larger than 5 MB'
  return null
}

/** The turn body: prompt and voice as before, plus `images` (as `{mimeType, data}`) only when there are some; throws for more than `MAX_IMAGES_PER_TURN`. */
export function buildTurnBody(prompt: string, voice: string, images?: TurnImageInput[]): PostTurnRequest {
  const list = images ?? []
  if (list.length > MAX_IMAGES_PER_TURN) {
    throw new Error(`at most ${MAX_IMAGES_PER_TURN} images per turn, got ${list.length}`)
  }
  const body: PostTurnRequest = { prompt, voice }
  if (list.length > 0) body.images = list.map((i) => ({ mimeType: i.mimeType, data: i.base64 }))
  return body
}

/** The URL of a stored turn attachment (fetch it with auth headers, not a plain img src). */
export function attachmentUrl(id: number): string {
  return buildUrl('/attachments/' + id)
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

/** GET /room/runs/`runId`: one run with step, work package and log tail. */
export function getRunDetail(runId: string): Promise<RunDetailResponse> {
  return request<RunDetailResponse>('GET', '/runs/' + seg(runId))
}

/** GET /room/version: version, git commit and build time of the running Gantry binary. */
export function getVersion(): Promise<VersionResponse> {
  return request<VersionResponse>('GET', '/version')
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

/** GET /room/manual-tasks: the manual tasks collected from finished runs. */
export function listManualTasks(): Promise<ManualTasksResponse> {
  return request<ManualTasksResponse>('GET', '/manual-tasks')
}

/** POST /room/manual-tasks/`id`/state: marks a task open, done or dismissed. */
export function setManualTaskState(id: number | string, state: ManualTaskState): Promise<ManualTaskStateResponse> {
  return request<ManualTaskStateResponse>('POST', `/manual-tasks/${seg(id)}/state`, { body: { state } })
}

/** GET /room/actions: actions newest first, optionally filtered by room and status. */
export function listActions(opts?: { room?: string; status?: string }): Promise<ActionsResponse> {
  return request<ActionsResponse>('GET', '/actions', { query: { room: opts?.room, status: opts?.status } })
}

/** POST /room/actions/`id`/approve: the only call that executes an action; `{confirm: true}` is sent only when asked (required for dangerous commands), otherwise no body. */
export function approveAction(id: number | string, opts?: ApproveRequest): Promise<ActionResponse> {
  if (opts?.confirm === true) {
    return request<ActionResponse>('POST', `/actions/${seg(id)}/approve`, { body: { confirm: true } })
  }
  return request<ActionResponse>('POST', `/actions/${seg(id)}/approve`)
}

/** POST /room/actions/`id`/reject: rejects a proposed action for good. */
export function rejectAction(id: number | string): Promise<ActionResponse> {
  return request<ActionResponse>('POST', `/actions/${seg(id)}/reject`)
}

/** GET /room/spend: totals per period split by source, model and workspace for a local date range. */
export function getSpend(params: { from?: string; to?: string; group?: SpendGroup }): Promise<SpendResponse> {
  return request<SpendResponse>('GET', '/spend', { query: spendQuery(params) })
}

/** GET /room/spend/items: individual spend entries newest first, paged by limit and offset. */
export function listSpendItems(params: {
  from?: string
  to?: string
  limit?: number
  offset?: number
}): Promise<SpendItemsResponse> {
  return request<SpendItemsResponse>('GET', '/spend/items', { query: spendItemsQuery(params) })
}

/** POST /room/rooms/`roomId`/turns: streams typed SSE events to `onEvent` in order (error and done included) and every unparsable frame to `onProblem`; optional `images` travel base64 in the body. */
export async function postTurn(
  roomId: string,
  prompt: string,
  voice: string,
  onEvent: (e: TurnEvent) => void,
  signal?: AbortSignal,
  onProblem?: (problem: string, frame: SseFrame) => void,
  images?: TurnImageInput[],
): Promise<void> {
  const body = buildTurnBody(prompt, voice, images)
  const res = await fetch(buildUrl(`/rooms/${seg(roomId)}/turns`), init('POST', body, signal))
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
