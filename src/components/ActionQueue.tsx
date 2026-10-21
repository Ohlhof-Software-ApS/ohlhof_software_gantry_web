import { useRef, useState } from 'react'
import { ApiError, approveAction, listActions, rejectAction } from '../api/client'
import type { RoomAction } from '../api/types'
import { usePolling } from '../hooks/usePolling'
import { allowedButtons, displayState, isTerminal, showsOutput, statusText } from '../lib/actionState'
import type { ActionDisplayState } from '../lib/actionState'

type Filter = 'all' | 'proposed' | 'executed' | 'rejected' | 'failed'
type Scope = 'all' | 'room'
type PendingKind = 'approve' | 'reject'

const FILTERS: Filter[] = ['all', 'proposed', 'executed', 'rejected', 'failed']

const STATE_STYLES: Record<ActionDisplayState, string> = {
  proposed: 'bg-amber-100 text-amber-800 border-amber-300',
  approved: 'bg-blue-100 text-blue-800 border-blue-300',
  executed: 'bg-green-100 text-green-800 border-green-300',
  rejected: 'bg-neutral-200 text-neutral-700 border-neutral-300',
  failed: 'bg-red-100 text-red-800 border-red-300',
  unknown: 'bg-neutral-100 text-neutral-600 border-neutral-300',
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'unauthorized – open settings and enter the token'
    if (err.status === 503) return `room store unavailable (${err.message})`
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

function formatTime(raw: string | null | undefined): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString()
}

/** Props of the action queue; `roomId` enables the optional this-room scope. */
export type ActionQueueProps = { roomId?: string }

/** The approval-gated action queue: states, verbatim argv and output, and explicit Approve and Reject buttons. */
export function ActionQueue({ roomId }: ActionQueueProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const [scope, setScope] = useState<Scope>('all')
  const [overrides, setOverrides] = useState<Record<number, RoomAction>>({})
  const [pending, setPending] = useState<Record<number, PendingKind>>({})
  const [cardErrors, setCardErrors] = useState<Record<number, string>>({})
  const pendingRef = useRef<Set<number>>(new Set())

  const room = scope === 'room' && roomId ? roomId : undefined
  const { data, error, loading, refresh } = usePolling(
    () => listActions(room ? { room } : undefined),
    5000,
    [room],
  )

  const actions: RoomAction[] = (data?.actions ?? []).map((a) => {
    const o = overrides[a.id]
    if (o && !isTerminal(displayState(a))) return o
    return a
  })
  const visible = actions.filter((a) => filter === 'all' || displayState(a) === filter)

  async function decide(action: RoomAction, kind: PendingKind) {
    if (pendingRef.current.has(action.id)) return
    pendingRef.current.add(action.id)
    setPending((p) => ({ ...p, [action.id]: kind }))
    setCardErrors((e) => {
      const next = { ...e }
      delete next[action.id]
      return next
    })
    try {
      const res = kind === 'approve' ? await approveAction(action.id) : await rejectAction(action.id)
      if (res.action) setOverrides((o) => ({ ...o, [action.id]: res.action }))
    } catch (err) {
      setCardErrors((e) => ({ ...e, [action.id]: describeError(err) }))
    } finally {
      pendingRef.current.delete(action.id)
      setPending((p) => {
        const next = { ...p }
        delete next[action.id]
        return next
      })
      refresh()
    }
  }

  return (
    <div className="flex w-full flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">Actions ({visible.length})</h2>
        {loading && <span className="text-xs text-neutral-500">loading…</span>}
        <button
          type="button"
          onClick={refresh}
          className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300"
        >
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`rounded-full px-2 py-0.5 text-xs ${
              filter === f ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            {f}
          </button>
        ))}
        {roomId && (
          <button
            type="button"
            onClick={() => setScope((s) => (s === 'all' ? 'room' : 'all'))}
            aria-pressed={scope === 'room'}
            className={`ml-auto rounded-full px-2 py-0.5 text-xs ${
              scope === 'room' ? 'bg-sky-700 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            {scope === 'room' ? `room ${roomId}` : 'all rooms'}
          </button>
        )}
      </div>

      {error && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
      {data && visible.length === 0 && <p className="text-sm text-neutral-500">No actions.</p>}

      {visible.map((a) => {
        const state = displayState(a)
        const buttons = allowedButtons(a)
        const busy = pending[a.id]
        const params = Object.entries(a.params ?? {})
        return (
          <div key={a.id} className="flex flex-col gap-2 rounded border border-neutral-200 bg-white p-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold">#{a.id}</span>
              <span className="font-medium">{a.kind}</span>
              <span className={`rounded-full border px-2 text-xs ${STATE_STYLES[state]}`}>{statusText(a)}</span>
              <span className="text-xs text-neutral-500">{a.roomId}</span>
            </div>
            <div className="flex flex-wrap gap-x-3 text-xs text-neutral-500">
              {a.proposedAt && <span>proposed {formatTime(a.proposedAt)}</span>}
              {a.executedAt && <span>executed {formatTime(a.executedAt)}</span>}
              {a.rejectedAt && <span>rejected {formatTime(a.rejectedAt)}</span>}
            </div>
            {params.length > 0 && (
              <div className="flex flex-wrap gap-1 text-xs">
                {params.map(([k, v]) => (
                  <span key={k} className="rounded bg-neutral-100 px-1 font-mono break-all">
                    {k}={String(v)}
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-neutral-500">argv</span>
              <div className="flex flex-wrap gap-1">
                {(a.argv ?? []).map((arg, i) => (
                  <code
                    key={i}
                    className="rounded border border-neutral-300 bg-neutral-50 px-1 font-mono text-xs whitespace-pre-wrap break-all"
                  >
                    {arg}
                  </code>
                ))}
                {(a.argv ?? []).length === 0 && <span className="text-xs text-neutral-400">(empty)</span>}
              </div>
            </div>
            {showsOutput(state) && (
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap gap-x-3 text-xs">
                  {a.exitCode !== null && a.exitCode !== undefined && (
                    <span className={a.exitCode === 0 ? 'text-green-700' : 'font-semibold text-red-700'}>
                      exit {a.exitCode}
                    </span>
                  )}
                  {a.error && <span className="text-red-700 break-all">error: {a.error}</span>}
                </div>
                {a.outputTail && (
                  <pre className="max-h-64 overflow-auto rounded bg-neutral-900 p-2 font-mono text-xs text-neutral-100 whitespace-pre-wrap break-all">
                    {a.outputTail}
                  </pre>
                )}
              </div>
            )}
            {cardErrors[a.id] && (
              <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-xs text-red-700">
                {cardErrors[a.id]}
              </div>
            )}
            {buttons.length > 0 && (
              <div className="flex gap-2">
                {buttons.includes('approve') && (
                  <button
                    type="button"
                    disabled={busy !== undefined}
                    onClick={() => void decide(a, 'approve')}
                    className="rounded bg-green-700 px-3 py-1 text-sm text-white hover:bg-green-600 disabled:opacity-50"
                  >
                    {busy === 'approve' ? 'Running…' : 'Approve'}
                  </button>
                )}
                {buttons.includes('reject') && (
                  <button
                    type="button"
                    disabled={busy !== undefined}
                    onClick={() => void decide(a, 'reject')}
                    className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300 disabled:opacity-50"
                  >
                    {busy === 'reject' ? 'Rejecting…' : 'Reject'}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default ActionQueue
