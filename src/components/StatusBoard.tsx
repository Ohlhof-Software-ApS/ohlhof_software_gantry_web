import { getInbox, getStatus } from '../api/client'
import type { InboxEscalation, RunSummary } from '../api/types'
import { usePolling } from '../hooks/usePolling'

type Board = { runs: RunSummary[]; inbox: InboxEscalation[]; inboxOk: boolean; at: Date }

const STATUS_STYLES: Record<string, string> = {
  queued: 'bg-neutral-100 text-neutral-700 border-neutral-300',
  running: 'bg-blue-100 text-blue-800 border-blue-300',
  waiting_human: 'bg-amber-200 text-amber-900 border-amber-400 font-semibold',
  succeeded: 'bg-green-100 text-green-800 border-green-300',
  needs_changes: 'bg-orange-100 text-orange-800 border-orange-300',
  failed: 'bg-red-100 text-red-800 border-red-300',
  cancelled: 'bg-neutral-200 text-neutral-700 border-neutral-300',
  interrupted: 'bg-purple-100 text-purple-800 border-purple-300',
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

/** The escalation class of a run joined with the inbox by waiting escalation id (runId as fallback); `—` or `unknown` otherwise. */
export function escalationClassOf(run: RunSummary, inbox: InboxEscalation[]): string {
  const id = run.waitingEscalationId
  if (id) {
    const byId = inbox.find((e) => e.id === id)
    if (byId) return byId.escalationClass
    const byRun = inbox.find((e) => !e.id && e.runId === run.runId)
    return byRun ? byRun.escalationClass : 'unknown'
  }
  const byRun = inbox.find((e) => e.runId === run.runId)
  return byRun ? byRun.escalationClass : '—'
}

function usd(v: unknown): string {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n.toFixed(2) : '0.00'
}

function startText(raw: string | null): string {
  if (!raw) return 'not started'
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString()
}

/** Status board of the Gantry runs with status, waiting escalation class and start time, refreshed by polling. */
export function StatusBoard() {
  const { data, error, loading, refresh } = usePolling(loadBoard, 5000)
  const runs = data?.runs ?? []

  return (
    <div className="flex w-full flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">Runs ({runs.length})</h2>
        {data && <span className="text-xs text-neutral-500">refreshed {data.at.toLocaleTimeString()}</span>}
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300 disabled:opacity-50"
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {error && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
      {data && !data.inboxOk && <p className="text-xs text-amber-700">inbox unavailable</p>}
      {data && runs.length === 0 && <p className="text-sm text-neutral-500">No runs.</p>}
      <ul className="flex flex-col gap-2">
        {runs.map((r) => {
          const waiting = r.status === 'waiting_human'
          return (
            <li
              key={r.runId}
              className={`flex flex-col gap-1 rounded border p-2 text-sm ${
                waiting ? 'border-amber-400 bg-amber-50' : 'border-neutral-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium break-all">
                  {r.workspace || '?'}/{r.run || '?'}
                </span>
                <span
                  className={`rounded-full border px-2 text-xs ${
                    STATUS_STYLES[r.status] ?? 'bg-neutral-100 text-neutral-700 border-neutral-300'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <div className="font-mono text-xs text-neutral-500 break-all">{r.runId}</div>
              <div className="flex flex-wrap gap-x-3 text-xs text-neutral-600">
                <span>escalation: {escalationClassOf(r, data?.inbox ?? [])}</span>
                <span>started: {startText(r.startedAt)}</span>
                <span>
                  ${usd(r.spentUsd)} / ${usd(r.estimateUsd)}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default StatusBoard
