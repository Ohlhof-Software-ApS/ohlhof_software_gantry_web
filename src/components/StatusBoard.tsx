import { useCallback, useEffect, useState } from 'react'
import { Activity, RotateCw, TriangleAlert } from 'lucide-react'
import { getInbox, getRunDetail, getStatus, getVersion } from '../api/client'
import type { InboxEscalation, RunSummary } from '../api/types'
import { usePolling } from '../hooks/usePolling'
import { buildInfoText, mapRunDetail, mapVersion, wpLabel } from '../lib/runDetail'
import type { BuildInfo, RunDetailView } from '../lib/runDetail'
import { formatUsd, numberOrNull } from '../lib/spend'
import { escalationClassOf } from '../lib/statusJoin'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'

type Board = { runs: RunSummary[]; inbox: InboxEscalation[]; inboxOk: boolean; at: Date }

const ACTIVE_STATUSES = new Set<string>(['queued', 'running', 'waiting_human'])

const NEUTRAL_STYLE = 'border-border bg-surface-muted text-fg-muted'

const DETAIL_POLL_MS = 5000

const STATUS_STYLES: Record<string, string> = {
  queued: NEUTRAL_STYLE,
  running: 'border-info/40 bg-info/10 text-info',
  waiting_human: 'border-warning/50 bg-warning/15 text-warning font-semibold',
  succeeded: 'border-success/40 bg-success/10 text-success',
  needs_changes: 'border-prov-condensed/40 bg-prov-condensed/10 text-prov-condensed',
  failed: 'border-danger/40 bg-danger/10 text-danger',
  cancelled: NEUTRAL_STYLE,
  interrupted: 'border-voice-marketing/40 bg-voice-marketing/10 text-voice-marketing',
}

async function loadBoard(): Promise<Board> {
  const [status, inbox] = await Promise.all([
    getStatus(),
    getInbox()
      .then((r) => ({ items: r.escalations ?? [], ok: true }))
      .catch(() => ({ items: [] as InboxEscalation[], ok: false })),
  ])
  return { runs: status.runs ?? [], inbox: inbox.items, inboxOk: inbox.ok, at: new Date() }
}

function startText(raw: string | null): string {
  if (!raw) return 'not started'
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

function RunDetailBody({
  detail,
  error,
  onRetry,
}: {
  detail: RunDetailView | null
  error: string | null
  onRetry: () => void
}) {
  if (!detail && error) return <ErrorState message={error} onRetry={onRetry} />
  if (!detail) return <LoadingSkeleton rows={2} />
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-xs text-fg-muted">
      <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:gap-x-3">
        <span className="min-w-0 [overflow-wrap:anywhere]">
          step: <span className="font-mono text-fg">{detail.step ?? '—'}</span>
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">
          work package: <span className="text-fg">{wpLabel(detail)}</span>
        </span>
      </div>
      {detail.logTail ? (
        <pre className="max-h-64 overflow-auto rounded-control border border-border bg-surface-muted p-2 font-mono text-xs whitespace-pre-wrap text-fg [overflow-wrap:anywhere]">
          {detail.logTail}
        </pre>
      ) : (
        <p className="text-fg-subtle">no log yet</p>
      )}
      {error && <p className="text-warning">Refresh failed - showing the last loaded detail</p>}
    </div>
  )
}

/** Props of the status board: `onCount` receives the number of queued, running and waiting runs. */
export type StatusBoardProps = { onCount?: (n: number) => void }

/** Status board of the Gantry runs with status, waiting escalation class, start time and spend (missing amounts show '—'), refreshed by polling; a selected run shows its current step, work package and log tail, and a footer shows the Gantry build info. */
export function StatusBoard({ onCount }: StatusBoardProps) {
  const { data, error, loading, refresh } = usePolling(loadBoard, 5000)
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null)

  const loadDetail = useCallback(async (): Promise<RunDetailView | null> => {
    if (selectedRunId === null) return null
    return mapRunDetail(await getRunDetail(selectedRunId))
  }, [selectedRunId])
  const detailState = usePolling(loadDetail, DETAIL_POLL_MS, [selectedRunId])
  const rawDetail = detailState.data
  const detail =
    rawDetail && selectedRunId !== null && (rawDetail.runId === '' || rawDetail.runId === selectedRunId)
      ? rawDetail
      : null

  useEffect(() => {
    if (!data) return
    onCount?.(data.runs.filter((r) => ACTIVE_STATUSES.has(r.status)).length)
  }, [data, onCount])

  useEffect(() => {
    if (!data || selectedRunId === null) return
    if (!data.runs.some((r) => r.runId === selectedRunId)) setSelectedRunId(null)
  }, [data, selectedRunId])

  useEffect(() => {
    let cancelled = false
    getVersion()
      .then((res) => {
        if (!cancelled) setBuildInfo(mapVersion(res))
      })
      .catch(() => {
        if (!cancelled) setBuildInfo(mapVersion(null))
      })
    return () => {
      cancelled = true
    }
  }, [])

  function toggle(runId: string) {
    setSelectedRunId((current) => (current === runId ? null : runId))
  }

  let body
  if (!data && error) body = <ErrorState message={error} onRetry={refresh} />
  else if (!data) body = <LoadingSkeleton rows={3} />
  else if (data.runs.length === 0)
    body = (
      <EmptyState icon={Activity} title="No runs yet" hint="Runs started from the room or the CLI show up here." />
    )
  else {
    const inbox = data.inboxOk ? data.inbox : null
    body = (
      <ul className="flex flex-col gap-2">
        {data.runs.map((r) => {
          const waiting = r.status === 'waiting_human'
          const selected = r.runId === selectedRunId
          return (
            <li
              key={r.runId}
              className={`flex min-w-0 flex-col gap-1.5 rounded-card border text-sm ${
                waiting ? 'border-warning/50 bg-warning/5' : 'border-border bg-surface'
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(r.runId)}
                aria-expanded={selected}
                aria-pressed={selected}
                className="flex min-w-0 flex-col gap-1.5 rounded-card p-3 text-left hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 font-medium text-fg [overflow-wrap:anywhere]">
                    {r.workspace || '?'}/{r.run || '?'}
                  </span>
                  <span
                    className={`rounded-badge border px-1.5 py-px text-[11px] font-medium ${
                      STATUS_STYLES[r.status] ?? NEUTRAL_STYLE
                    }`}
                  >
                    {String(r.status).replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="min-w-0 font-mono text-xs text-fg-subtle [overflow-wrap:anywhere]">{r.runId}</div>
                <div className="flex min-w-0 flex-col gap-0.5 text-xs text-fg-muted sm:flex-row sm:flex-wrap sm:gap-x-3">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    escalation: <span className="font-mono">{escalationClassOf(r, inbox)}</span>
                  </span>
                  <span>started: {startText(r.startedAt)}</span>
                  <span className="tabular-nums">
                    {formatUsd(numberOrNull(r.spentUsd))} / {formatUsd(numberOrNull(r.estimateUsd))}
                  </span>
                </div>
              </button>
              {selected && (
                <div className="min-w-0 border-t border-border px-3 pt-2 pb-3">
                  <RunDetailBody detail={detail} error={detailState.error} onRetry={detailState.refresh} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-fg">
            Runs <span className="font-normal text-fg-subtle tabular-nums">{data ? data.runs.length : ''}</span>
          </h2>
          <p className="h-4 text-xs text-fg-subtle">{data ? `Last updated ${data.at.toLocaleTimeString()}` : ''}</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh runs"
          title="Refresh"
          className="inline-flex h-10 w-10 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed"
        >
          <RotateCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {data && (error || !data.inboxOk) && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning"
        >
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate" title={error ?? undefined}>
            {error
              ? 'Refresh failed - showing the last loaded runs'
              : 'Inbox unavailable - escalation classes unknown'}
          </span>
        </div>
      )}
      {body}
      {buildInfo && (
        <p
          className="min-w-0 truncate text-xs text-fg-muted"
          title={`version ${buildInfo.version}, commit ${buildInfo.commit}, built ${buildInfo.buildTime}`}
        >
          Gantry {buildInfoText(buildInfo)}
        </p>
      )}
    </div>
  )
}

export default StatusBoard
