/** Body of every error response of the room API. */
export interface ApiErrorBody {
  error: string
}

/** GET /room/health response. */
export interface HealthResponse {
  store: 'available' | 'unavailable'
}

/** Known run statuses of the Gantry run queue. */
export const RUN_STATUSES = [
  'queued',
  'running',
  'waiting_human',
  'succeeded',
  'needs_changes',
  'failed',
  'cancelled',
  'interrupted',
] as const

/** A run status; unknown values are tolerated as plain strings. */
export type RunStatus = (typeof RUN_STATUSES)[number] | (string & {})

/** One run as listed by GET /room/status. */
export interface RunSummary {
  runId: string
  status: RunStatus
  workspace: string
  run: string
  createdAt: string
  startedAt: string | null
  updatedAt: string
  spentUsd: number
  estimateUsd: number
  steps: unknown
  waitingEscalationId: string | null
  pid: number | null
}

/** GET /room/status response. */
export interface StatusResponse {
  runs: RunSummary[]
}

/** GET /room/runs/`runId` response: one run with its current step, work package (implement only) and log tail; extra fields are tolerated. */
export interface RunDetailResponse {
  runId?: string
  summary?: RunSummary
  state?: Record<string, unknown>
  escalations?: unknown[]
  step?: unknown
  wp?: { index?: number; title?: string } | null
  logTail?: string
  [key: string]: unknown
}

/** GET /room/version response: the build triple of the running binary; extra fields are tolerated. */
export interface VersionResponse {
  version?: string
  commit?: string
  buildTime?: string
  [key: string]: unknown
}

/** The kind of a room. */
export type RoomKind = 'workspace' | 'general'

/** A room: 'general' or 'ws-' plus a workspace name. */
export interface Room {
  id: string
  kind: RoomKind
  workspace: string
  created: string
}

/** The id of the room that is not bound to a workspace. */
export const GENERAL_ROOM_ID = 'general'

/** GET /room/rooms response. */
export interface RoomsResponse {
  rooms: Room[]
}

/** POST /room/rooms body (workspace name or 'general'). */
export interface CreateRoomRequest {
  name: string
}

/** POST /room/rooms response. */
export interface CreateRoomResponse {
  room: Room
}

/** The role of a turn. */
export type TurnRole = 'user' | 'assistant' | 'tool'

/** An image picked in the composer: mime type plus raw base64 (no data: prefix). */
export interface TurnImageInput {
  mimeType: string
  base64: string
}

/** One image as the turn endpoint reads it: mime type plus raw base64 in `data`. */
export interface TurnImageWire {
  mimeType: string
  data: string
}

/** A stored image attachment of a turn; the bytes are served by GET /room/attachments/`id`. */
export interface TurnAttachment {
  id: number
  mimeType: string
}

/** A verbatim conversation turn; assistant turns may carry per-answer call totals (read them via `turnTotalsOf`). */
export interface Turn {
  id: number
  roomId: string
  role: TurnRole
  voice: string
  model: string
  content: string
  created: string
  attachments?: TurnAttachment[]
  callTotals?: unknown
  calls?: unknown
  usage?: unknown
}

/** GET /room/rooms/`roomId`/turns response, oldest first. */
export interface TurnsResponse {
  turns: Turn[]
}

/** GET /room/turns/`turnId` response. */
export interface TurnResponse {
  turn: Turn
}

/** POST /room/rooms/`roomId`/turns body; answered with SSE (images only present when attached). */
export interface PostTurnRequest {
  prompt: string
  voice?: string
  images?: TurnImageWire[]
}

/** The kind of a search hit. */
export type SearchHitKind = 'turn' | 'summary' | 'journal'

/** One full-text search result. */
export interface SearchHit {
  kind: SearchHitKind
  id: number
  roomId: string
  text: string
  score: number
  turnId: number | null
  day: string | null
  created: string
}

/** GET /room/search response. */
export interface SearchResponse {
  hits: SearchHit[]
}

/** The built-in voice ids a user can pick. */
export const VOICE_IDS = ['lead', 'critic', 'ux', 'marketing'] as const

/** One of the built-in voice ids. */
export type VoiceId = (typeof VOICE_IDS)[number]

/** The state of one voice in a room (nudge is computed by the server). */
export interface VoiceState {
  voiceId: string
  turnsSinceLastSpoke: number
  everSpoke: boolean
  nudge: boolean
  available: boolean
  reason: string
}

/** GET /room/voices response. */
export interface VoicesResponse {
  room: string
  voices: VoiceState[]
}

/** One answer option of an escalation. */
export interface EscalationOption {
  id: string
  label: string
  consequence: string
}

/** One waiting escalation of the inbox; id (runId.eN) is the escId used in URLs. */
export interface InboxEscalation {
  id: string
  runId: string
  workspace: string
  run: string
  escalationClass: string
  question: string
  context: string
  options: EscalationOption[]
  recommendation: string
  signature: string
  step: string | null
  createdAt: string | null
}

/** GET /room/inbox response. */
export interface InboxResponse {
  escalations: InboxEscalation[]
}

/** POST /room/inbox/`escId`/draft body. */
export interface DraftRequest {
  room?: string
}

/** POST /room/inbox/`escId`/draft response; newer servers add the structured parts (draft then equals answerText). */
export interface DraftResponse {
  escalationId: string
  draft: string
  /** Exactly the text for gantry answer. */
  answerText?: string
  /** The preselected option id (missing, empty or null when none). */
  option?: string | null
  /** The lead's markdown reasoning, already stored as a turn in the room conversation. */
  reasoning?: string
}

/** POST /room/inbox/`escId`/answer body (text or option required). */
export interface AnswerRequest {
  text?: string
  option?: string
  room?: string
}

/** POST /room/inbox/`escId`/answer response; the action is only proposed and does not execute. */
export interface AnswerResponse {
  action: RoomAction
}

/** The states a manual task from a finished run can have. */
export const MANUAL_TASK_STATES = ['open', 'done', 'dismissed'] as const

/** One manual task state. */
export type ManualTaskState = (typeof MANUAL_TASK_STATES)[number]

/** One manual task collected from a finished run, kept until Frank marks it done or dismisses it. */
export interface ManualTask {
  id: number
  runId: string
  kind: string
  target: string
  text: string
  state: ManualTaskState
  created?: string
  updated?: string
}

/** GET /room/manual-tasks response. */
export interface ManualTasksResponse {
  tasks: ManualTask[]
}

/** POST /room/manual-tasks/`id`/state body. */
export interface ManualTaskStateRequest {
  state: ManualTaskState
}

/** POST /room/manual-tasks/`id`/state response. */
export interface ManualTaskStateResponse {
  task: ManualTask
}

/** The action kinds a voice or Frank may propose. */
export const ACTION_KINDS = ['answer', 'validate', 'run', 'cancel', 'merge', 'write_file', 'command'] as const

/** One action kind. */
export type ActionKind = (typeof ACTION_KINDS)[number]

/** The statuses of an action. */
export const ACTION_STATUSES = ['proposed', 'approved', 'executed', 'rejected', 'failed'] as const

/** One action status. */
export type ActionStatus = (typeof ACTION_STATUSES)[number]

/** An approval-gated action; write_file and command carry their details in params. */
export interface RoomAction {
  id: number
  roomId: string
  turnId: number | null
  kind: ActionKind
  params: Record<string, unknown>
  status: ActionStatus
  argv: string[]
  outputTail: string
  exitCode: number | null
  error: string
  proposedAt: string | null
  approvedAt: string | null
  executedAt: string | null
  rejectedAt: string | null
  dangerous?: boolean
}

/** GET /room/actions response, newest first. */
export interface ActionsResponse {
  actions: RoomAction[]
}

/** Response of approve and reject. */
export interface ActionResponse {
  action: RoomAction
}

/** Optional body of POST /room/actions/`id`/approve; confirm is required for dangerous commands. */
export interface ApproveRequest {
  confirm?: boolean
}

/** The SSE event names of a turn answer. */
export const TURN_EVENT_NAMES = ['started', 'context', 'tool', 'warning', 'answer', 'error', 'done'] as const

/** One turn event name. */
export type TurnEventName = (typeof TURN_EVENT_NAMES)[number]

/** Payload of the started event. */
export interface StartedData {
  turnId: number
  voice: string
}

/** Payload of the context event. */
export interface ContextData {
  items: unknown
  labels: string[]
  memoryTokens: number
}

/** Payload of a tool event. */
export interface ToolData {
  round: number
  tool: string
  label: string
  truncated: boolean
}

/** Payload of a warning event. */
export interface WarningData {
  message: string
}

/** Payload of the answer event. */
export interface AnswerData {
  turnId: number
  voice: string
  model: string
  content: string
  proposedActionIds: number[]
}

/** Payload of an error event. */
export interface ErrorData {
  message: string
}

/** Payload of the final done event. */
export interface DoneData {
  turnId: number
}

/** A typed turn phase event; order: started, context, tool*, warning*, answer, warning?, done (error replaces the rest). */
export type TurnEvent =
  | { type: 'started'; data: StartedData }
  | { type: 'context'; data: ContextData }
  | { type: 'tool'; data: ToolData }
  | { type: 'warning'; data: WarningData }
  | { type: 'answer'; data: AnswerData }
  | { type: 'error'; data: ErrorData }
  | { type: 'done'; data: DoneData }

/** The spend groupings GET /room/spend accepts. */
export const SPEND_GROUPS = ['day', 'week', 'month'] as const

/** One spend grouping: day, week or month. */
export type SpendGroup = (typeof SPEND_GROUPS)[number]

/** The normalized spend sources: room voices and Gantry runs. */
export type SpendSource = 'room' | 'runs'

/** Summed spend of a set of calls; missing numbers count as 0. */
export interface SpendTotals {
  calls: number
  inputTokens: number
  outputTokens: number
  costUsd: number
  computedCostCalls?: number
  unknownCostCalls?: number
  durationMs?: number
}

/** A raw breakdown as the server sends it: a record keyed by name or an array of objects with a key field. */
export type SpendBreakdownRaw = Record<string, unknown> | unknown[] | null | undefined

/** One raw period of GET /room/spend (keys like `2026-05-04`, `2026-W19` or `2026-05`). */
export interface SpendPeriodRaw {
  period?: string
  key?: string
  total?: unknown
  bySource?: SpendBreakdownRaw
  byModel?: SpendBreakdownRaw
  byWorkspace?: SpendBreakdownRaw
}

/** GET /room/spend response; parsed tolerantly by the normalizers in `lib/spend`. */
export interface SpendResponse {
  from?: string | null
  to?: string | null
  group?: string
  total?: unknown
  periods?: unknown
  bySource?: SpendBreakdownRaw
  byModel?: SpendBreakdownRaw
  byWorkspace?: SpendBreakdownRaw
}

/** One entry of GET /room/spend/items: a room voice call or a Gantry run call; the server sends the computed-cost flag as `computed` (`costComputed` is an accepted fallback). */
export interface SpendItem {
  time?: string
  source?: string
  workspace?: string | null
  roomId?: string | null
  runId?: string | null
  turnId?: number | null
  voice?: string | null
  role?: string | null
  step?: string | null
  model?: string | null
  route?: string | null
  inputTokens?: number | null
  outputTokens?: number | null
  costUsd?: number | null
  computed?: boolean
  costComputed?: boolean
  durationMs?: number | null
  ok?: boolean
  error?: string | null
}

/** GET /room/spend/items response, newest first. */
export interface SpendItemsResponse {
  items?: SpendItem[]
  total?: number
  offset?: number
  limit?: number
  nextOffset?: number | null
  hasMore?: boolean
}

/** The per-answer call totals of an assistant turn, summed by the server from its call records. */
export interface TurnCallTotals {
  calls: number
  inputTokens: number
  outputTokens: number
  costUsd: number | null
  durationMs: number
}
