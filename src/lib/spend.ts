import { buildUrl } from '../api/client'
import type { QueryValue } from '../api/client'
import type {
  SpendBreakdownRaw,
  SpendGroup,
  SpendItem,
  SpendItemsResponse,
  SpendResponse,
  SpendTotals,
  TurnCallTotals,
} from '../api/types'

/** The marker rendered for a number that is missing or failed to load; never a 0. */
export const MISSING = '—'

/** Query parameters of GET /room/spend. */
export type SpendParams = { from?: string; to?: string; group?: SpendGroup }

/** Query parameters of GET /room/spend/items. */
export type SpendItemsParams = { from?: string; to?: string; limit?: number; offset?: number }

/** Spend totals where every field the server did not send stays null instead of 0. */
export type SpendTotalsOrMissing = { [K in keyof SpendTotals]: SpendTotals[K] | null }

/** One normalized breakdown row: its key and totals (missing fields null). */
export type SpendBreakdownEntry = { key: string; totals: SpendTotalsOrMissing }

/** One normalized period: key as the server sent it, totals, room/runs split and model/workspace breakdowns (missing fields null). */
export type SpendPeriod = {
  key: string
  total: SpendTotalsOrMissing
  room: SpendTotalsOrMissing
  runs: SpendTotalsOrMissing
  byModel: SpendBreakdownEntry[]
  byWorkspace: SpendBreakdownEntry[]
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const WEEK_RE = /^(\d{4})-W(\d{1,2})$/
const MONTH_RE = /^(\d{4})-(\d{2})$/

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** A finite number, or a numeric string parsed to a finite number; null for everything else. */
export function numberOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function num0(v: unknown): number {
  return numberOrNull(v) ?? 0
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** The plain query of GET /room/spend; undefined and empty values are dropped. */
export function spendQuery(params: SpendParams): Record<string, QueryValue> {
  const q: Record<string, QueryValue> = {}
  if (params.from) q.from = params.from
  if (params.to) q.to = params.to
  if (params.group) q.group = params.group
  return q
}

/** The plain query of GET /room/spend/items; undefined and empty values are dropped and offset 0 is omitted. */
export function spendItemsQuery(params: SpendItemsParams): Record<string, QueryValue> {
  const q: Record<string, QueryValue> = {}
  if (params.from) q.from = params.from
  if (params.to) q.to = params.to
  if (typeof params.limit === 'number' && Number.isFinite(params.limit) && params.limit > 0) q.limit = params.limit
  if (typeof params.offset === 'number' && Number.isFinite(params.offset) && params.offset > 0) q.offset = params.offset
  return q
}

/** The relative URL of GET /room/spend for `params`. */
export function spendUrl(params: SpendParams): string {
  return buildUrl('/spend', spendQuery(params))
}

/** The relative URL of GET /room/spend/items for `params`. */
export function spendItemsUrl(params: SpendItemsParams): string {
  return buildUrl('/spend/items', spendItemsQuery(params))
}

/** A USD amount: '—' when missing, `$0.00` for 0, `<$0.01` below half a cent, else `$` plus two decimals. */
export function formatUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || typeof v !== 'number' || Number.isNaN(v)) return MISSING
  if (v === 0) return '$0.00'
  if (v > 0 && v < 0.005) return '<$0.01'
  return `$${v.toFixed(2)}`
}

/** A token count: '—' when missing, plain below 1000, `12.3k` below a million, `1.2M` above. */
export function formatTokens(n: number | null | undefined): string {
  const v = numberOrNull(n)
  if (v === null) return MISSING
  const abs = Math.abs(v)
  if (abs < 1000) return String(Math.round(v))
  if (abs < 1_000_000) return `${(v / 1000).toFixed(1)}k`
  return `${(v / 1_000_000).toFixed(1)}M`
}

/** A duration: '—' when missing, `850ms` below a second, `8.2s` below a minute, `3m 05s` above. */
export function formatDurationMs(ms: number | null | undefined): string {
  const raw = numberOrNull(ms)
  if (raw === null) return MISSING
  const v = Math.max(0, raw)
  if (v < 1000) return `${Math.round(v)}ms`
  if (v < 60_000) return `${(v / 1000).toFixed(1)}s`
  const total = Math.round(v / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}m ${String(s).padStart(2, '0')}s`
}

/** A call count with the right noun (`1 call`, `3 calls`); '—' when missing. */
export function formatCalls(n: number | null | undefined): string {
  const v = numberOrNull(n)
  if (v === null) return MISSING
  return `${v} ${v === 1 ? 'call' : 'calls'}`
}

function parseDay(key: string): Date | null {
  const m = DAY_RE.exec(key)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const date = new Date(y, mo - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null
  return date
}

function dayLabel(date: Date): string {
  return `${SHORT_DAYS[date.getDay()]} ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** A readable period label: `Mon 4 May 2026`, `Week 19, 2026` (or `Week of ...` for a Monday date key), `May 2026`; unparsable keys unchanged. */
export function formatPeriod(key: string, group: SpendGroup): string {
  const k = (key ?? '').trim()
  if (group === 'week') {
    const w = WEEK_RE.exec(k)
    if (w) {
      const week = Number(w[2])
      if (week >= 1 && week <= 53) return `Week ${week}, ${w[1]}`
      return key
    }
    const d = parseDay(k)
    return d ? `Week of ${dayLabel(d)}` : key
  }
  if (group === 'month') {
    const m = MONTH_RE.exec(k)
    if (!m) return key
    const mo = Number(m[2])
    if (mo < 1 || mo > 12) return key
    return `${LONG_MONTHS[mo - 1]} ${m[1]}`
  }
  const d = parseDay(k)
  return d ? dayLabel(d) : key
}

/** The local date of `d` as `yyyy-mm-dd`. */
export function localDateKey(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, '0')
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** The default local date range of a group, ending today: 14 days, 8 weeks (from a Monday) or 6 months (from the 1st). */
export function defaultRange(group: SpendGroup, now: Date = new Date()): { from: string; to: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let from: Date
  if (group === 'week') {
    const sinceMonday = (today.getDay() + 6) % 7
    from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - sinceMonday - 49)
  } else if (group === 'month') {
    from = new Date(today.getFullYear(), today.getMonth() - 5, 1)
  } else {
    from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13)
  }
  return { from: localDateKey(from), to: localDateKey(today) }
}

/** The offset of the next items page, or null when there is none. */
export function nextOffset(resp: SpendItemsResponse, currentOffset: number, pageSize: number): number | null {
  const items = Array.isArray(resp?.items) ? resp.items : []
  if (typeof resp?.nextOffset === 'number' && Number.isFinite(resp.nextOffset)) return resp.nextOffset
  if (resp?.hasMore === false) return null
  const next = currentOffset + items.length
  if (typeof resp?.total === 'number' && Number.isFinite(resp.total)) return next < resp.total ? next : null
  if (items.length > 0 && items.length === pageSize) return next
  return null
}

/** Spend totals from any raw object; coerces missing numbers to 0 (legacy, the UI must use `normalizeTotalsOrMissing`), never throws. */
export function normalizeTotals(raw: unknown): SpendTotals {
  const o = isObject(raw) ? raw : {}
  return {
    calls: num0(o.calls ?? o.callCount),
    inputTokens: num0(o.inputTokens),
    outputTokens: num0(o.outputTokens),
    costUsd: num0(o.costUsd),
    computedCostCalls: num0(o.computedCostCalls),
    unknownCostCalls: num0(o.unknownCostCalls),
    durationMs: num0(o.durationMs ?? o.totalDurationMs),
  }
}

/** Totals with every field missing (null). */
export function missingTotals(): SpendTotalsOrMissing {
  return {
    calls: null,
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    computedCostCalls: null,
    unknownCostCalls: null,
    durationMs: null,
  }
}

/** Spend totals from any raw object; every missing or non-numeric field stays null, a non-object gives `missingTotals()`; never throws. */
export function normalizeTotalsOrMissing(raw: unknown): SpendTotalsOrMissing {
  if (!isObject(raw)) return missingTotals()
  return {
    calls: numberOrNull(raw.calls ?? raw.callCount),
    inputTokens: numberOrNull(raw.inputTokens),
    outputTokens: numberOrNull(raw.outputTokens),
    costUsd: numberOrNull(raw.costUsd),
    computedCostCalls: numberOrNull(raw.computedCostCalls),
    unknownCostCalls: numberOrNull(raw.unknownCostCalls),
    durationMs: numberOrNull(raw.durationMs ?? raw.totalDurationMs),
  }
}

function addNullable(a: number | null | undefined, b: number | null | undefined): number | null {
  const x = a ?? null
  const y = b ?? null
  if (x === null) return y
  if (y === null) return x
  return x + y
}

function addTotalsOrMissing(a: SpendTotalsOrMissing, b: SpendTotalsOrMissing): SpendTotalsOrMissing {
  return {
    calls: addNullable(a.calls, b.calls),
    inputTokens: addNullable(a.inputTokens, b.inputTokens),
    outputTokens: addNullable(a.outputTokens, b.outputTokens),
    costUsd: addNullable(a.costUsd, b.costUsd),
    computedCostCalls: addNullable(a.computedCostCalls, b.computedCostCalls),
    unknownCostCalls: addNullable(a.unknownCostCalls, b.unknownCostCalls),
    durationMs: addNullable(a.durationMs, b.durationMs),
  }
}

function zeroFilled(t: SpendTotalsOrMissing): SpendTotals {
  return {
    calls: t.calls ?? 0,
    inputTokens: t.inputTokens ?? 0,
    outputTokens: t.outputTokens ?? 0,
    costUsd: t.costUsd ?? 0,
    computedCostCalls: t.computedCostCalls ?? 0,
    unknownCostCalls: t.unknownCostCalls ?? 0,
    durationMs: t.durationMs ?? 0,
  }
}

function keyOf(o: Record<string, unknown>): string {
  for (const k of ['key', 'source', 'model', 'workspace', 'name']) {
    const v = o[k]
    if (typeof v === 'string') return v
  }
  return ''
}

/** Breakdown rows from a record keyed by name or an array of keyed objects, sorted by cost descending (null cost last, ties keep input order); never throws. */
export function normalizeBreakdown(raw: unknown): SpendBreakdownEntry[] {
  const out: SpendBreakdownEntry[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isObject(item)) continue
      const totals = isObject(item.totals) ? item.totals : item
      out.push({ key: keyOf(item), totals: normalizeTotalsOrMissing(totals) })
    }
  } else if (isObject(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      if (!isObject(value)) continue
      out.push({ key, totals: normalizeTotalsOrMissing(value) })
    }
  }
  return out.sort((a, b) => {
    const x = a.totals.costUsd
    const y = b.totals.costUsd
    if (x === null && y === null) return 0
    if (x === null) return 1
    if (y === null) return -1
    return y - x
  })
}

/** The room and runs totals of a source breakdown (`run` counts as `runs`); a missing source gives `missingTotals()`, missing fields stay null. */
export function sourceTotalsOrMissing(
  raw: SpendBreakdownRaw | unknown,
): { room: SpendTotalsOrMissing; runs: SpendTotalsOrMissing } {
  let room: SpendTotalsOrMissing | null = null
  let runs: SpendTotalsOrMissing | null = null
  for (const e of normalizeBreakdown(raw)) {
    const k = e.key.trim().toLowerCase()
    if (k === 'room') room = room ? addTotalsOrMissing(room, e.totals) : e.totals
    else if (k === 'runs' || k === 'run') runs = runs ? addTotalsOrMissing(runs, e.totals) : e.totals
  }
  return { room: room ?? missingTotals(), runs: runs ?? missingTotals() }
}

/** The room and runs totals of a source breakdown (`run` counts as `runs`); coerces missing sources and fields to 0 (legacy, the UI must use `sourceTotalsOrMissing`). */
export function sourceTotals(raw: SpendBreakdownRaw | unknown): { room: SpendTotals; runs: SpendTotals } {
  const s = sourceTotalsOrMissing(raw)
  return { room: zeroFilled(s.room), runs: zeroFilled(s.runs) }
}

/** The periods of a spend response, normalized with missing fields kept null and sorted newest first by key; never throws. */
export function normalizePeriods(resp: SpendResponse | null | undefined): SpendPeriod[] {
  const raw = resp?.periods
  const rows: { key: string; value: Record<string, unknown> }[] = []
  if (Array.isArray(raw)) {
    for (const p of raw) {
      if (!isObject(p)) continue
      rows.push({ key: str(p.period) || str(p.key), value: p })
    }
  } else if (isObject(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      if (isObject(value)) rows.push({ key, value })
    }
  }
  const out = rows.map(({ key, value }) => {
    const split = sourceTotalsOrMissing(value.bySource)
    return {
      key,
      total: normalizeTotalsOrMissing(value.total ?? value),
      room: split.room,
      runs: split.runs,
      byModel: normalizeBreakdown(value.byModel),
      byWorkspace: normalizeBreakdown(value.byWorkspace),
    }
  })
  return out.sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0))
}

/** True when the server computed the cost of the item from prices instead of recording it: the server key `computed` wins, `costComputed` is the fallback. */
export function isComputedCost(item: SpendItem): boolean {
  if (typeof item?.computed === 'boolean') return item.computed
  return item?.costComputed === true
}

/** True when the item is a room voice call (else a Gantry run call). */
export function isRoomItem(item: SpendItem): boolean {
  return (item?.source ?? '').trim().toLowerCase() === 'room'
}

/** The voice (room) or role/step (run) of an item; '' when none. */
export function itemActor(item: SpendItem): string {
  for (const v of [item?.voice, item?.role, item?.step]) {
    if (typeof v === 'string' && v.trim() !== '') return v
  }
  return ''
}

/** The room id of a room entry or the run id of a run entry; '' when none. */
export function itemOrigin(item: SpendItem): string {
  const v = isRoomItem(item) ? item.roomId : item.runId
  return typeof v === 'string' ? v : ''
}

/** The per-answer call totals of a turn (`callTotals`, an object `calls`, then `usage`), or null when none exist. */
export function turnTotalsOf(turn: { callTotals?: unknown; calls?: unknown; usage?: unknown } | null | undefined): TurnCallTotals | null {
  if (!turn) return null
  const candidate = [turn.callTotals, turn.calls, turn.usage].find((c) => isObject(c))
  if (!isObject(candidate)) return null
  const cost = numberOrNull(candidate.costUsd)
  return {
    calls: num0(candidate.calls ?? candidate.callCount),
    inputTokens: num0(candidate.inputTokens),
    outputTokens: num0(candidate.outputTokens),
    costUsd: cost,
    durationMs: num0(candidate.durationMs ?? candidate.totalDurationMs),
  }
}
