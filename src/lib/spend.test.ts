import { describe, expect, it } from 'vitest'
import {
  defaultRange,
  formatPeriod,
  formatUsd,
  nextOffset,
  normalizeBreakdown,
  normalizePeriods,
  sourceTotals,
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
    expect(rows[0].totals.inputTokens).toBe(0)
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
