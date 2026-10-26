import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSpend, listSpendItems } from '../api/client'
import type { SpendItemsResponse, SpendResponse, Turn } from '../api/types'
import {
  MISSING,
  defaultRange,
  formatCalls,
  formatDurationMs,
  formatPeriod,
  formatTokens,
  formatUsd,
  isComputedCost,
  itemActor,
  itemOrigin,
  missingTotals,
  nextOffset,
  normalizeBreakdown,
  normalizePeriods,
  normalizeTotals,
  normalizeTotalsOrMissing,
  numberOrNull,
  sourceTotals,
  sourceTotalsOrMissing,
  spendItemsUrl,
  spendUrl,
  turnTotalsOf,
} from './spend'

function parse(u: string): URL {
  return new URL(u, 'http://x')
}

function dateOf(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

describe('spend URLs', () => {
  it('builds /room/spend with the query values', () => {
    const u = spendUrl({ from: '2026-05-01', to: '2026-05-06', group: 'week' })
    expect(u.startsWith('/room/spend')).toBe(true)
    expect(u.includes('://')).toBe(false)
    const url = parse(u)
    expect(url.pathname).toBe('/room/spend')
    expect(url.searchParams.get('from')).toBe('2026-05-01')
    expect(url.searchParams.get('to')).toBe('2026-05-06')
    expect(url.searchParams.get('group')).toBe('week')
  })

  it('builds /room/spend/items with paging', () => {
    const u = spendItemsUrl({ from: '2026-05-01', to: '2026-05-06', limit: 50, offset: 100 })
    expect(u.startsWith('/room/spend/items')).toBe(true)
    expect(u.includes('://')).toBe(false)
    const url = parse(u)
    expect(url.pathname).toBe('/room/spend/items')
    expect(url.searchParams.get('limit')).toBe('50')
    expect(url.searchParams.get('offset')).toBe('100')
    expect(url.searchParams.get('from')).toBe('2026-05-01')
  })

  it('omits empty values and offset 0', () => {
    expect(spendUrl({})).toBe('/room/spend')
    expect(spendUrl({ from: '', to: undefined })).toBe('/room/spend')
    const url = parse(spendItemsUrl({ from: '', limit: 50, offset: 0 }))
    expect(url.searchParams.has('offset')).toBe(false)
    expect(url.searchParams.has('from')).toBe(false)
    expect(url.searchParams.get('limit')).toBe('50')
  })
})

describe('formatUsd', () => {
  it('formats like the core price table', () => {
    expect(formatUsd(0)).toBe('$0.00')
    expect(formatUsd(0.004)).toBe('<$0.01')
    expect(formatUsd(0.005)).toBe('$0.01')
    expect(formatUsd(1.234)).toBe('$1.23')
    expect(formatUsd(null)).toBe('—')
    expect(formatUsd(Number.NaN)).toBe('—')
  })
})

describe('formatters for known and missing values', () => {
  it('keeps the exact output for known values', () => {
    expect(formatTokens(950)).toBe('950')
    expect(formatTokens(1234)).toBe('1.2k')
    expect(formatTokens(2_500_000)).toBe('2.5M')
    expect(formatDurationMs(850)).toBe('850ms')
    expect(formatDurationMs(8200)).toBe('8.2s')
    expect(formatDurationMs(185_000)).toBe('3m 05s')
    expect(formatCalls(1)).toBe('1 call')
    expect(formatCalls(3)).toBe('3 calls')
  })

  it('formats a real 0 as 0', () => {
    expect(formatUsd(0)).toBe('$0.00')
    expect(formatTokens(0)).toBe('0')
    expect(formatDurationMs(0)).toBe('0ms')
    expect(formatCalls(0)).toBe('0 calls')
  })

  it('formats missing values as the missing marker, never as 0', () => {
    expect(MISSING).toBe('—')
    for (const v of [null, undefined, Number.NaN]) {
      expect(formatUsd(v)).toBe(MISSING)
      expect(formatTokens(v)).toBe(MISSING)
      expect(formatDurationMs(v)).toBe(MISSING)
      expect(formatCalls(v)).toBe(MISSING)
    }
  })

  it('never formats a missing totals field as a zero', () => {
    const t = normalizeTotalsOrMissing({})
    expect(formatUsd(t.costUsd)).not.toBe('$0.00')
    expect(formatCalls(t.calls)).not.toBe('0 calls')
    expect(formatTokens(t.inputTokens)).not.toBe('0')
    expect(formatDurationMs(t.durationMs)).not.toBe('0ms')
    expect(formatUsd(t.costUsd)).toBe('—')
    expect(formatCalls(t.calls)).toBe('—')
    expect(formatTokens(t.inputTokens)).toBe('—')
    expect(formatDurationMs(t.durationMs)).toBe('—')
  })
})

describe('numberOrNull', () => {
  it('accepts finite numbers and numeric strings only', () => {
    expect(numberOrNull(3)).toBe(3)
    expect(numberOrNull(0)).toBe(0)
    expect(numberOrNull('3.5')).toBe(3.5)
    expect(numberOrNull(' 7 ')).toBe(7)
    expect(numberOrNull('')).toBeNull()
    expect(numberOrNull('abc')).toBeNull()
    expect(numberOrNull(Number.NaN)).toBeNull()
    expect(numberOrNull(Number.POSITIVE_INFINITY)).toBeNull()
    expect(numberOrNull({})).toBeNull()
    expect(numberOrNull(null)).toBeNull()
    expect(numberOrNull(undefined)).toBeNull()
  })
})

describe('null-aware normalizers', () => {
  it('keeps missing totals fields null', () => {
    const t = normalizeTotalsOrMissing({ calls: 2, costUsd: 0 })
    expect(t.calls).toBe(2)
    expect(t.costUsd).toBe(0)
    expect(t.inputTokens).toBeNull()
    expect(t.outputTokens).toBeNull()
    expect(t.durationMs).toBeNull()
    expect(t.computedCostCalls).toBeNull()
    expect(normalizeTotalsOrMissing('junk')).toEqual(missingTotals())
    expect(normalizeTotalsOrMissing(undefined)).toEqual(missingTotals())
  })

  it('gives a missing source all-null totals', () => {
    const s = sourceTotalsOrMissing({ room: { costUsd: 1, calls: 2 } })
    expect(s.room.costUsd).toBe(1)
    expect(s.room.calls).toBe(2)
    expect(s.room.inputTokens).toBeNull()
    expect(s.runs).toEqual(missingTotals())
    expect(sourceTotalsOrMissing(undefined).room).toEqual(missingTotals())
  })

  it('adds run and runs per field when both are present', () => {
    const s = sourceTotalsOrMissing([
      { source: 'run', costUsd: 1, calls: 1 },
      { source: 'runs', costUsd: 2 },
    ])
    expect(s.runs.costUsd).toBe(3)
    expect(s.runs.calls).toBe(1)
    expect(s.runs.inputTokens).toBeNull()
  })

  it('keeps the missing fields of a period null', () => {
    const [p] = normalizePeriods({ periods: [{ period: '2026-05-01', total: { costUsd: 1 } }] })
    expect(p.total.costUsd).toBe(1)
    expect(p.total.calls).toBeNull()
    expect(p.total.inputTokens).toBeNull()
    expect(p.room).toEqual(missingTotals())
    expect(p.runs).toEqual(missingTotals())
  })

  it('sorts a null cost last and keeps ties in input order', () => {
    const rows = normalizeBreakdown({ a: { calls: 1 }, b: { costUsd: 1 }, c: { costUsd: 2 }, d: { costUsd: 1 } })
    expect(rows.map((r) => r.key)).toEqual(['c', 'b', 'd', 'a'])
  })
})

describe('formatPeriod', () => {
  it('formats each group', () => {
    expect(formatPeriod('2026-05-04', 'day')).toBe('Mon 4 May 2026')
    expect(formatPeriod('2026-W19', 'week')).toBe('Week 19, 2026')
    expect(formatPeriod('2026-05', 'month')).toBe('May 2026')
  })

  it('returns unparsable keys unchanged', () => {
    expect(formatPeriod('garbage', 'day')).toBe('garbage')
    expect(formatPeriod('2026-13', 'month')).toBe('2026-13')
    expect(formatPeriod('x', 'week')).toBe('x')
  })
})

describe('defaultRange', () => {
  const now = new Date(2026, 4, 6)
  it('covers 14 days', () => {
    expect(defaultRange('day', now)).toEqual({ from: '2026-04-23', to: '2026-05-06' })
  })
  it('starts weeks on a Monday', () => {
    const r = defaultRange('week', now)
    expect(r.to).toBe('2026-05-06')
    expect(dateOf(r.from).getDay()).toBe(1)
    expect(r.from).toBe('2026-03-16')
  })
  it('starts months on the 1st 5 months back', () => {
    expect(defaultRange('month', now)).toEqual({ from: '2025-12-01', to: '2026-05-06' })
  })
})

describe('normalizers', () => {
  it('reads a record breakdown sorted by cost', () => {
    const rows = normalizeBreakdown({ a: { calls: 1, costUsd: 1 }, b: { calls: 2, costUsd: 3 } })
    expect(rows.map((r) => r.key)).toEqual(['b', 'a'])
    expect(rows[0].totals.calls).toBe(2)
    expect(rows[0].totals.inputTokens).toBeNull()
  })

  it('reads an array breakdown with different key fields', () => {
    const rows = normalizeBreakdown([
      { model: 'm1', costUsd: 0.5, calls: 1 },
      { workspace: 'w', costUsd: 2, calls: 4 },
      { key: 'k', totals: { costUsd: 1, calls: 2 } },
      'junk',
    ])
    expect(rows.map((r) => r.key)).toEqual(['w', 'k', 'm1'])
    expect(rows[1].totals.calls).toBe(2)
  })

  it('maps the run alias to runs', () => {
    const s = sourceTotals([
      { source: 'run', costUsd: 2, calls: 1 },
      { source: 'room', costUsd: 0.5, calls: 3 },
    ])
    expect(s.runs.costUsd).toBe(2)
    expect(s.room.calls).toBe(3)
    const r = sourceTotals({ runs: { costUsd: 1 } })
    expect(r.runs.costUsd).toBe(1)
    expect(r.room.costUsd).toBe(0)
    expect(sourceTotals(undefined).room.calls).toBe(0)
  })

  it('sorts periods newest first', () => {
    const p = normalizePeriods({
      periods: [
        { period: '2026-05-01', total: { costUsd: 1 } },
        { period: '2026-05-03', total: { costUsd: 2 }, bySource: { room: { costUsd: 2 } } },
      ],
    })
    expect(p.map((x) => x.key)).toEqual(['2026-05-03', '2026-05-01'])
    expect(p[0].room.costUsd).toBe(2)
    expect(normalizePeriods(null)).toEqual([])
  })
})

describe('nextOffset', () => {
  const items = (n: number) => Array.from({ length: n }, () => ({}))
  it('uses an explicit nextOffset', () => {
    expect(nextOffset({ items: items(50), nextOffset: 50 }, 0, 50)).toBe(50)
  })
  it('stops when hasMore is false', () => {
    expect(nextOffset({ items: items(50), hasMore: false }, 0, 50)).toBeNull()
  })
  it('uses the total when known', () => {
    expect(nextOffset({ items: items(50), total: 120 }, 50, 50)).toBe(100)
    expect(nextOffset({ items: items(20), total: 120 }, 100, 50)).toBeNull()
  })
  it('falls back to a full page', () => {
    expect(nextOffset({ items: items(50) }, 0, 50)).toBe(50)
    expect(nextOffset({ items: items(10) }, 0, 50)).toBeNull()
    expect(nextOffset({}, 0, 50)).toBeNull()
  })
})

describe('turnTotalsOf', () => {
  it('reads callTotals', () => {
    const t = turnTotalsOf({
      callTotals: { calls: 3, inputTokens: 3000, outputTokens: 300, costUsd: 0.01 + 0.02 + 0.03, durationMs: 4500 },
    })
    expect(t?.calls).toBe(3)
    expect(t?.costUsd).toBeCloseTo(0.06)
    expect(t?.durationMs).toBe(4500)
  })
  it('returns null without totals', () => {
    expect(turnTotalsOf({})).toBeNull()
    expect(turnTotalsOf(null)).toBeNull()
  })
  it('ignores an array calls and falls through to usage', () => {
    expect(turnTotalsOf({ calls: [{ id: 1 }] })).toBeNull()
    const t = turnTotalsOf({ calls: [{ id: 1 }], usage: { callCount: 2, totalDurationMs: 10 } })
    expect(t?.calls).toBe(2)
    expect(t?.durationMs).toBe(10)
    expect(t?.costUsd).toBeNull()
  })
})

// Fixtures shaped exactly like the server's SpendService JSON and the turn JSON of the room router.
function totals(calls: number, input: number, output: number, cost: number, computed: number, durationMs: number) {
  return {
    calls,
    inputTokens: input,
    outputTokens: output,
    costUsd: cost,
    computedCostCalls: computed,
    unknownCostCalls: 0,
    durationMs,
  }
}

const SERVER_SPEND: SpendResponse = {
  from: '2026-05-04',
  to: '2026-05-06',
  group: 'day',
  periods: [
    {
      period: '2026-05-04',
      total: totals(3, 6000, 600, 0.6, 1, 9000),
      bySource: {
        room: totals(2, 2000, 200, 0.1, 0, 3000),
        runs: totals(1, 4000, 400, 0.5, 1, 6000),
      },
      byModel: {
        'claude-sonnet-4': totals(2, 2000, 200, 0.1, 0, 3000),
        'gemini-2.5-pro': totals(1, 4000, 400, 0.5, 1, 6000),
      },
      byWorkspace: {
        gantry: totals(3, 6000, 600, 0.6, 1, 9000),
      },
    },
    {
      period: '2026-05-05',
      total: totals(1, 1000, 100, 0.05, 0, 1500),
      bySource: {
        room: totals(1, 1000, 100, 0.05, 0, 1500),
        runs: totals(0, 0, 0, 0, 0, 0),
      },
      byModel: { 'claude-sonnet-4': totals(1, 1000, 100, 0.05, 0, 1500) },
      byWorkspace: { gantry: totals(1, 1000, 100, 0.05, 0, 1500) },
    },
  ],
  total: totals(4, 7000, 700, 0.65, 1, 10500),
}

const SERVER_ITEMS: SpendItemsResponse = {
  items: [
    {
      time: '2026-05-05T09:00:00.000Z',
      source: 'room',
      workspace: 'gantry',
      roomId: 'ws-gantry',
      runId: '',
      turnId: 12,
      role: 'lead',
      step: '',
      model: 'claude-sonnet-4',
      inputTokens: 1000,
      outputTokens: 100,
      costUsd: 0.05,
      computed: false,
      durationMs: 1500,
      ok: true,
    },
    {
      time: '2026-05-04T08:00:00.000Z',
      source: 'runs',
      workspace: 'gantry',
      roomId: '',
      runId: '2026-05-04_0800_gantry_room-core-6',
      turnId: null,
      role: 'implement',
      step: 'implement',
      model: 'gemini-2.5-pro',
      inputTokens: 4000,
      outputTokens: 400,
      costUsd: 0.5,
      computed: true,
      durationMs: 6000,
      ok: true,
    },
  ],
  total: 2,
  offset: 0,
  limit: 50,
  nextOffset: null,
}

const SERVER_TURN: Turn = {
  id: 13,
  roomId: 'ws-gantry',
  role: 'assistant',
  voice: 'lead',
  model: 'claude-sonnet-4',
  content: 'Answer',
  created: '2026-05-05T09:00:05.000Z',
  attachments: [],
  callTotals: { calls: 3, inputTokens: 3000, outputTokens: 300, costUsd: 0.06, unknownCostCalls: 0, durationMs: 4500 },
}

describe('server-shaped spend JSON', () => {
  it('reads period totals and the room/runs split', () => {
    const periods = normalizePeriods(SERVER_SPEND)
    expect(periods.map((p) => p.key)).toEqual(['2026-05-05', '2026-05-04'])
    const day = periods[1]
    expect(day.total.calls).toBe(3)
    expect(day.total.costUsd).toBeCloseTo(0.6)
    expect(day.total.computedCostCalls).toBe(1)
    expect(day.room.calls).toBe(2)
    expect(day.room.costUsd).toBeCloseTo(0.1)
    expect(day.runs.calls).toBe(1)
    expect(day.runs.costUsd).toBeCloseTo(0.5)
    expect(day.byModel.map((e) => e.key)).toEqual(['gemini-2.5-pro', 'claude-sonnet-4'])
    expect(day.byWorkspace[0].key).toBe('gantry')
    const overall = normalizeTotals(SERVER_SPEND.total)
    expect(overall.calls).toBe(4)
    expect(overall.costUsd).toBeCloseTo(0.65)
    expect(overall.durationMs).toBe(10500)
    const overallOrMissing = normalizeTotalsOrMissing(SERVER_SPEND.total)
    expect(overallOrMissing.calls).toBe(4)
    expect(overallOrMissing.unknownCostCalls).toBe(0)
  })

  it('formats a Monday week key', () => {
    expect(formatPeriod('2026-05-04', 'week')).toBe('Week of Mon 4 May 2026')
  })

  it('marks items the server flags as computed', () => {
    const [room, run] = SERVER_ITEMS.items ?? []
    expect(isComputedCost(run)).toBe(true)
    expect(isComputedCost(room)).toBe(false)
    expect(isComputedCost({ costComputed: true })).toBe(true)
    expect(isComputedCost({ computed: false, costComputed: true })).toBe(false)
    expect(itemActor(room)).toBe('lead')
    expect(itemOrigin(room)).toBe('ws-gantry')
    expect(itemOrigin(run)).toBe('2026-05-04_0800_gantry_room-core-6')
  })

  it('ends paging at nextOffset null', () => {
    expect(nextOffset(SERVER_ITEMS, 0, 50)).toBeNull()
    expect(nextOffset({ ...SERVER_ITEMS, nextOffset: 2 }, 0, 2)).toBe(2)
  })

  it('reads callTotals of a server-shaped assistant turn', () => {
    const t = turnTotalsOf(SERVER_TURN)
    expect(t).not.toBeNull()
    expect(t?.calls).toBe(3)
    expect(t?.costUsd).toBeCloseTo(0.06)
    expect(t?.inputTokens).toBe(3000)
    expect(t?.outputTokens).toBe(300)
    expect(t?.durationMs).toBe(4500)
  })
})

describe('getSpend and listSpendItems through fetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function jsonResponse(body: unknown): Response {
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }

  it('normalizes the fetched server JSON', async () => {
    const fn = vi.fn((url: string) =>
      Promise.resolve(jsonResponse(url.startsWith('/room/spend/items') ? SERVER_ITEMS : SERVER_SPEND)),
    )
    vi.stubGlobal('fetch', fn)

    const spend = await getSpend({ from: '2026-05-04', to: '2026-05-06', group: 'day' })
    const items = await listSpendItems({ from: '2026-05-04', to: '2026-05-06', limit: 50 })

    const urls = fn.mock.calls.map((c) => parse(String(c[0])))
    expect(urls[0].pathname).toBe('/room/spend')
    expect(urls[0].searchParams.get('group')).toBe('day')
    expect(urls[1].pathname).toBe('/room/spend/items')
    expect(urls[1].searchParams.get('limit')).toBe('50')

    const periods = normalizePeriods(spend)
    const day = periods.find((p) => p.key === '2026-05-04')
    expect(day?.room.costUsd).toBeCloseTo(0.1)
    expect(day?.runs.costUsd).toBeCloseTo(0.5)
    expect(normalizeTotals(spend.total).costUsd).toBeCloseTo(0.65)

    const list = items.items ?? []
    expect(list).toHaveLength(2)
    expect(list.map(isComputedCost)).toEqual([false, true])
    expect(nextOffset(items, 0, 50)).toBeNull()
  })
})
