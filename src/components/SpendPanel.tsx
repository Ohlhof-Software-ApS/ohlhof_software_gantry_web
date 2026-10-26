import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Coins, RefreshCw, TriangleAlert } from 'lucide-react'
import { getSpend, listSpendItems } from '../api/client'
import type { SpendGroup, SpendItem, SpendResponse } from '../api/types'
import { SPEND_GROUPS } from '../api/types'
import {
  MISSING,
  defaultRange,
  formatCalls,
  formatDurationMs,
  formatPeriod,
  formatTokens,
  formatUsd,
  isComputedCost,
  isRoomItem,
  itemActor,
  itemOrigin,
  nextOffset,
  normalizeBreakdown,
  normalizePeriods,
  normalizeTotalsOrMissing,
  sourceTotalsOrMissing,
} from '../lib/spend'
import type { SpendBreakdownEntry, SpendTotalsOrMissing } from '../lib/spend'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'

const PAGE_SIZE = 50
const BREAKDOWN_TOP = 5
const COMPUTED_TITLE = 'computed from prices, no recorded cost'

const GROUP_LABELS: Record<SpendGroup, string> = { day: 'Day', week: 'Week', month: 'Month' }

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function timeOf(raw: string | undefined): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

function tokenPair(input: number | null | undefined, output: number | null | undefined): string {
  if ((input === null || input === undefined) && (output === null || output === undefined)) return MISSING
  return `${formatTokens(input)} in / ${formatTokens(output)} out`
}

function tokensText(t: SpendTotalsOrMissing): string {
  return tokenPair(t.inputTokens, t.outputTokens)
}

// A collapsible breakdown list (by model or by workspace) showing the top entries until expanded.
function Breakdown({ title, entries }: { title: string; entries: SpendBreakdownEntry[] }) {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const shown = all ? entries : entries.slice(0, BREAKDOWN_TOP)
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <div className="rounded-card border border-border bg-surface">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 px-3 text-left text-sm font-medium text-fg"
      >
        <Chevron className="h-4 w-4 shrink-0 text-fg-muted" strokeWidth={1.75} aria-hidden="true" />
        <span className="flex-1">{title}</span>
        <span className="text-xs font-normal text-fg-subtle tabular-nums">{entries.length}</span>
      </button>
      {open && (
        <ul className="flex flex-col gap-1 border-t border-border px-3 py-2">
          {entries.length === 0 && <li className="text-xs text-fg-subtle">No entries</li>}
          {shown.map((e) => (
            <li key={e.key || '(none)'} className="flex min-w-0 items-baseline gap-2 text-xs">
              <span className="min-w-0 flex-1 font-mono text-fg [overflow-wrap:anywhere]">{e.key || '(none)'}</span>
              <span className="shrink-0 text-fg-subtle tabular-nums">{formatCalls(e.totals.calls)}</span>
              <span className="shrink-0 font-medium text-fg tabular-nums">{formatUsd(e.totals.costUsd)}</span>
            </li>
          ))}
          {entries.length > BREAKDOWN_TOP && (
            <li>
              <button
                type="button"
                onClick={() => setAll((a) => !a)}
                className="min-h-10 text-xs font-medium text-accent hover:underline"
              >
                {all ? 'Show top entries' : `Show all ${entries.length}`}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

// One spend entry as a stacked card readable on phone width.
function ItemCard({ item }: { item: SpendItem }) {
  const room = isRoomItem(item)
  const origin = itemOrigin(item)
  const actor = itemActor(item)
  const computed = isComputedCost(item)
  const failed = item.ok === false
  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-card border border-border bg-surface p-3 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          className={`rounded-badge border px-1.5 py-px text-[11px] font-medium ${
            room ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border bg-surface-muted text-fg-muted'
          }`}
        >
          {room ? 'Room' : 'Run'}
        </span>
        <span className="text-xs text-fg-subtle">{timeOf(item.time)}</span>
        <span className="ml-auto inline-flex items-center gap-1 font-semibold text-fg tabular-nums">
          {computed ? (
            <span title={COMPUTED_TITLE}>≈{formatUsd(item.costUsd)}</span>
          ) : (
            <span>{formatUsd(item.costUsd)}</span>
          )}
          {computed && (
            <span
              title={COMPUTED_TITLE}
              className="rounded-badge border border-border bg-surface-muted px-1 py-px text-[10px] font-medium text-fg-muted"
            >
              computed
            </span>
          )}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        {item.workspace && <span className="min-w-0 font-medium text-fg [overflow-wrap:anywhere]">{item.workspace}</span>}
        {origin && <span className="min-w-0 font-mono [overflow-wrap:anywhere]">{origin}</span>}
        {actor && <span className="min-w-0 [overflow-wrap:anywhere]">{actor}</span>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-xs text-fg-subtle tabular-nums">
        {item.model && (
          <span className="min-w-0 font-mono [overflow-wrap:anywhere]" title={item.route ?? item.model}>
            {item.model}
          </span>
        )}
        <span>{tokenPair(item.inputTokens, item.outputTokens)}</span>
        <span>{formatDurationMs(item.durationMs)}</span>
      </div>
      {failed && (
        <div className="flex items-start gap-1.5 text-xs text-danger">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">failed{item.error ? `: ${item.error}` : ''}</span>
        </div>
      )}
    </li>
  )
}

/** Props of the spend panel (none). */
export type SpendPanelProps = Record<string, never>

/** The spend history: day/week/month totals split by source, model and workspace, plus paged newest-first entries; missing numbers show '—', never 0. */
export function SpendPanel() {
  const [group, setGroup] = useState<SpendGroup>('day')
  const range = useMemo(() => defaultRange(group), [group])
  const [reload, setReload] = useState(0)

  const [totals, setTotals] = useState<SpendResponse | null>(null)
  const [totalsError, setTotalsError] = useState<string | null>(null)
  const [totalsLoading, setTotalsLoading] = useState(false)

  const [items, setItems] = useState<SpendItem[] | null>(null)
  const [itemsError, setItemsError] = useState<string | null>(null)
  const [itemsLoading, setItemsLoading] = useState(false)
  const [next, setNext] = useState<number | null>(null)
  const itemsSeq = useRef(0)

  useEffect(() => {
    let active = true
    setTotalsLoading(true)
    setTotalsError(null)
    getSpend({ from: range.from, to: range.to, group })
      .then((res) => {
        if (active) setTotals(res)
      })
      .catch((err: unknown) => {
        if (active) setTotalsError(messageOf(err))
      })
      .finally(() => {
        if (active) setTotalsLoading(false)
      })
    return () => {
      active = false
    }
  }, [group, range.from, range.to, reload])

  const loadItems = useCallback(
    (offset: number) => {
      const seq = ++itemsSeq.current
      setItemsLoading(true)
      setItemsError(null)
      listSpendItems({ from: range.from, to: range.to, limit: PAGE_SIZE, offset })
        .then((res) => {
          if (seq !== itemsSeq.current) return
          const page = Array.isArray(res?.items) ? res.items : []
          setItems((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]))
          setNext(nextOffset(res ?? {}, offset, PAGE_SIZE))
        })
        .catch((err: unknown) => {
          if (seq === itemsSeq.current) setItemsError(messageOf(err))
        })
        .finally(() => {
          if (seq === itemsSeq.current) setItemsLoading(false)
        })
    },
    [range.from, range.to],
  )

  useEffect(() => {
    setItems(null)
    setNext(null)
    loadItems(0)
  }, [loadItems, reload])

  function chooseGroup(g: SpendGroup) {
    if (g === group) return
    setTotals(null)
    setGroup(g)
  }

  const refresh = () => setReload((r) => r + 1)

  const total = normalizeTotalsOrMissing(totals?.total)
  const split = sourceTotalsOrMissing(totals?.bySource)
  const periods = normalizePeriods(totals)
  const byModel = normalizeBreakdown(totals?.byModel)
  const byWorkspace = normalizeBreakdown(totals?.byWorkspace)
  const computedCalls = total.computedCostCalls
  const showComputed = typeof computedCalls === 'number' && computedCalls > 0

  let totalsBody
  if (!totals && totalsError) totalsBody = <ErrorState message={totalsError} onRetry={refresh} />
  else if (!totals) totalsBody = <LoadingSkeleton rows={3} />
  else
    totalsBody = (
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-1.5 rounded-card border border-border bg-surface-muted p-3">
          <div className="flex items-baseline gap-2">
            <span className="flex-1 text-xs text-fg-muted">Total</span>
            <span className="text-xl font-semibold text-fg tabular-nums">{formatUsd(total.costUsd)}</span>
          </div>
          <div className="flex flex-wrap gap-x-3 text-xs text-fg-muted tabular-nums">
            <span>{formatCalls(total.calls)}</span>
            <span>{tokensText(total)}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="rounded-control border border-border bg-surface px-2 py-1.5">
              <div className="text-fg-subtle">Room</div>
              <div className="font-medium text-fg">{formatUsd(split.room.costUsd)}</div>
              <div className="text-fg-subtle">{formatCalls(split.room.calls)}</div>
            </div>
            <div className="rounded-control border border-border bg-surface px-2 py-1.5">
              <div className="text-fg-subtle">Runs</div>
              <div className="font-medium text-fg">{formatUsd(split.runs.costUsd)}</div>
              <div className="text-fg-subtle">{formatCalls(split.runs.calls)}</div>
            </div>
          </div>
          {showComputed && (
            <p className="text-xs text-fg-subtle" title={COMPUTED_TITLE}>
              ≈ {computedCalls} calls priced from the price table
            </p>
          )}
        </div>

        {periods.length === 0 ? (
          <EmptyState icon={Coins} title="No spend in this range" hint="AI calls of the room and of runs show up here." />
        ) : (
          <ul className="flex flex-col gap-2">
            {periods.map((p) => (
              <li key={p.key} className="flex min-w-0 flex-col gap-1 rounded-card border border-border bg-surface p-3 text-sm">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium text-fg" title={p.key}>
                    {formatPeriod(p.key, group)}
                  </span>
                  <span className="shrink-0 font-semibold text-fg tabular-nums">{formatUsd(p.total.costUsd)}</span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-xs text-fg-muted tabular-nums">
                  <span>{formatCalls(p.total.calls)}</span>
                  <span>{tokensText(p.total)}</span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-xs text-fg-subtle tabular-nums">
                  <span>Room {formatUsd(p.room.costUsd)}</span>
                  <span>Runs {formatUsd(p.runs.costUsd)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Breakdown title="By model" entries={byModel} />
        <Breakdown title="By workspace" entries={byWorkspace} />
      </div>
    )

  let itemsBody
  if (items === null && itemsError) itemsBody = <ErrorState message={itemsError} onRetry={() => loadItems(0)} />
  else if (items === null) itemsBody = <LoadingSkeleton rows={3} />
  else if (items.length === 0) itemsBody = <EmptyState icon={Coins} title="No entries in this range" />
  else
    itemsBody = (
      <div className="flex flex-col gap-2">
        <ul className="flex flex-col gap-2">
          {items.map((item, i) => (
            <ItemCard key={`${item.time ?? ''}-${itemOrigin(item)}-${i}`} item={item} />
          ))}
        </ul>
        {itemsError && <ErrorState message={itemsError} onRetry={() => next !== null && loadItems(next)} />}
        {next !== null && (
          <button
            type="button"
            disabled={itemsLoading}
            onClick={() => loadItems(next)}
            className="inline-flex min-h-10 items-center justify-center rounded-control border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {itemsLoading ? 'Loading…' : 'Load more'}
          </button>
        )}
      </div>
    )

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-fg">Spend</h2>
          <p className="text-xs text-fg-subtle tabular-nums">
            {range.from} – {range.to}
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          aria-label="Refresh spend"
          title="Refresh"
          className="inline-flex h-10 w-10 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
        >
          <RefreshCw
            className={`h-4 w-4 ${totalsLoading || itemsLoading ? 'animate-spin' : ''}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>
      </div>

      <div role="group" aria-label="Group spend by" className="flex gap-0.5 rounded-control border border-border bg-surface-muted p-0.5">
        {SPEND_GROUPS.map((g) => {
          const active = g === group
          return (
            <button
              key={g}
              type="button"
              onClick={() => chooseGroup(g)}
              aria-pressed={active}
              className={`min-h-10 flex-1 rounded-control px-2.5 text-xs ${
                active ? 'bg-surface font-medium text-fg shadow-sm ring-1 ring-border' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {GROUP_LABELS[g]}
            </button>
          )
        })}
      </div>

      {totals && totalsError && (
        <div role="status" className="flex items-center gap-2 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate" title={totalsError}>
            Refresh failed - showing the last loaded totals
          </span>
        </div>
      )}

      {totalsBody}

      <h3 className="pt-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">Entries</h3>
      {itemsBody}
    </div>
  )
}

export default SpendPanel
