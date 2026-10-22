import { useEffect, useRef, useState } from 'react'
import { Check, ListChecks, LoaderCircle, RotateCw, TriangleAlert, X } from 'lucide-react'
import { approveAction, isUnauthorized, listActions, rejectAction } from '../api/client'
import type { RoomAction } from '../api/types'
import { usePolling } from '../hooks/usePolling'
import {
  allowedButtons,
  commandLineOf,
  diffLineClass,
  displayState,
  isDangerous,
  isTerminal,
  showsOutput,
  statusText,
  workingDirOf,
  writeTargetOf,
} from '../lib/actionState'
import type { ActionDisplayState } from '../lib/actionState'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'

type Filter = 'all' | 'proposed' | 'approved' | 'executed' | 'rejected' | 'failed'
type Scope = 'all' | 'room'
type PendingKind = 'approve' | 'confirm' | 'reject'

const FILTERS: Filter[] = ['all', 'proposed', 'approved', 'executed', 'rejected', 'failed']

const STATE_STYLES: Record<ActionDisplayState, string> = {
  proposed: 'border-warning/40 bg-warning/10 text-warning',
  approved: 'border-info/40 bg-info/10 text-info',
  executed: 'border-success/40 bg-success/10 text-success',
  rejected: 'border-border bg-surface-muted text-fg-muted',
  failed: 'border-danger/40 bg-danger/10 text-danger',
  unknown: 'border-border bg-surface-muted text-fg-subtle',
}

const DIFF_STYLES: Record<'add' | 'del' | 'hunk' | 'ctx', string> = {
  add: 'text-success',
  del: 'text-danger',
  hunk: 'text-fg-subtle',
  ctx: 'text-fg',
}

const EMPTY_HINT = 'Voices propose actions here; nothing runs until you approve.'

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function formatTime(raw: string | null | undefined): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

// The write_file view: target path, new-file badge and the coloured diff (or the content when there is no diff).
function WriteFileView({ action }: { action: RoomAction }) {
  const target = writeTargetOf(action)
  if (!target) return null
  const content = typeof action.params?.content === 'string' ? action.params.content : ''
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <code className="min-w-0 font-mono text-xs break-all text-fg">{target.path || '(no path)'}</code>
        {target.newFile && (
          <span className="rounded-badge border border-info/40 bg-info/10 px-1.5 py-px text-[11px] font-medium text-info">
            new file
          </span>
        )}
      </div>
      {target.diff ? (
        <pre className="max-h-80 overflow-auto rounded-control border border-border bg-surface-muted p-2 font-mono text-xs whitespace-pre">
          {target.diff.split('\n').map((line, i) => (
            <span key={i} className={`block ${DIFF_STYLES[diffLineClass(line)]}`}>
              {line === '' ? ' ' : line}
            </span>
          ))}
        </pre>
      ) : (
        content && (
          <pre className="max-h-80 overflow-auto rounded-control border border-border bg-surface-muted p-2 font-mono text-xs whitespace-pre-wrap break-all text-fg">
            {content}
          </pre>
        )
      )}
    </div>
  )
}

// The command view: the exact command line, its working directory and the dangerous badge.
function CommandView({ action }: { action: RoomAction }) {
  const line = commandLineOf(action) ?? ''
  const cwd = workingDirOf(action)
  const dangerous = isDangerous(action)
  const pattern = typeof action.params?.matchedPattern === 'string' ? action.params.matchedPattern : ''
  return (
    <div className="flex flex-col gap-1">
      {dangerous && (
        <span
          title={pattern ? `matches deny pattern ${pattern}` : 'matches a deny pattern'}
          className="inline-flex w-fit items-center gap-1 rounded-badge border border-danger/40 bg-danger/10 px-1.5 py-px text-[11px] font-medium text-danger"
        >
          <TriangleAlert className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          dangerous
        </span>
      )}
      <pre className="overflow-x-auto rounded-control border border-border bg-surface-muted p-2 font-mono text-xs whitespace-pre-wrap break-all text-fg">
        {line || '(empty)'}
      </pre>
      {cwd && <span className="font-mono text-xs break-all text-fg-subtle">in {cwd}</span>}
    </div>
  )
}

/** Props of the action queue: `roomId` enables the this-room scope, `onDecided` fires after approve or reject, `onCount` gets the proposed count. */
export type ActionQueueProps = { roomId?: string; onDecided?: () => void; onCount?: (n: number) => void }

/** The approval-gated action queue: state filters, write_file diffs, command lines, verbatim argv and output, and explicit Approve, Confirm and Reject buttons. */
export function ActionQueue({ roomId, onDecided, onCount }: ActionQueueProps) {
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

  useEffect(() => {
    if (!data || room) return
    onCount?.((data.actions ?? []).filter((a) => displayState(a) === 'proposed').length)
  }, [data, room, onCount])

  const actions: RoomAction[] = (data?.actions ?? []).map((a) => {
    const o = overrides[a.id]
    if (o && !isTerminal(displayState(a))) return o
    return a
  })
  const visible = actions.filter((a) => filter === 'all' || displayState(a) === filter)

  function dismissCardError(id: number) {
    setCardErrors((e) => {
      const next = { ...e }
      delete next[id]
      return next
    })
  }

  async function decide(action: RoomAction, kind: PendingKind) {
    if (pendingRef.current.has(action.id)) return
    pendingRef.current.add(action.id)
    setPending((p) => ({ ...p, [action.id]: kind }))
    dismissCardError(action.id)
    try {
      const res =
        kind === 'reject'
          ? await rejectAction(action.id)
          : kind === 'confirm'
            ? await approveAction(action.id, { confirm: true })
            : await approveAction(action.id)
      if (res.action) setOverrides((o) => ({ ...o, [action.id]: res.action }))
    } catch (err) {
      if (!isUnauthorized(err)) setCardErrors((e) => ({ ...e, [action.id]: messageOf(err) }))
    } finally {
      pendingRef.current.delete(action.id)
      setPending((p) => {
        const next = { ...p }
        delete next[action.id]
        return next
      })
      refresh()
      onDecided?.()
    }
  }

  let body
  if (!data && error) {
    body = <ErrorState message={error} onRetry={refresh} />
  } else if (!data) {
    body = <LoadingSkeleton rows={3} />
  } else if (visible.length === 0) {
    body =
      filter === 'all' ? (
        <EmptyState icon={ListChecks} title="No actions" hint={EMPTY_HINT} />
      ) : (
        <EmptyState icon={ListChecks} title={`No ${filter} actions`} hint="Pick another filter to see the rest." />
      )
  } else {
    body = (
      <ul className="flex flex-col gap-2">
        {visible.map((a) => {
          const state = displayState(a)
          const buttons = allowedButtons(a)
          const busy = pending[a.id]
          const isWrite = a.kind === 'write_file'
          const isCommand = a.kind === 'command'
          const params = Object.entries(a.params ?? {})
          const argv = a.argv ?? []
          return (
            <li key={a.id} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3 text-sm">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-fg-subtle">#{a.id}</span>
                <span className="font-medium text-fg">{a.kind}</span>
                <span className={`rounded-badge border px-1.5 py-px text-[11px] font-medium ${STATE_STYLES[state]}`}>
                  {statusText(a)}
                </span>
                <span className="ml-auto min-w-0 truncate font-mono text-xs text-fg-subtle">{a.roomId}</span>
              </div>
              {(a.proposedAt || a.executedAt || a.rejectedAt) && (
                <div className="flex flex-wrap gap-x-3 text-xs text-fg-subtle">
                  {a.proposedAt && <span>proposed {formatTime(a.proposedAt)}</span>}
                  {a.executedAt && <span>executed {formatTime(a.executedAt)}</span>}
                  {a.rejectedAt && <span>rejected {formatTime(a.rejectedAt)}</span>}
                </div>
              )}
              {isWrite && <WriteFileView action={a} />}
              {isCommand && <CommandView action={a} />}
              {!isWrite && !isCommand && params.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {params.map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded-badge bg-surface-muted px-1.5 font-mono text-xs break-all text-fg-muted"
                    >
                      {k}={String(v)}
                    </span>
                  ))}
                </div>
              )}
              {!isWrite && !isCommand && (
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-fg-subtle">argv</span>
                  <div className="flex flex-wrap gap-1">
                    {argv.map((arg, i) => (
                      <code
                        key={i}
                        className="rounded-badge border border-border bg-surface-muted px-1.5 font-mono text-xs whitespace-pre-wrap break-all text-fg"
                      >
                        {arg}
                      </code>
                    ))}
                    {argv.length === 0 && <span className="text-xs text-fg-subtle">(empty)</span>}
                  </div>
                </div>
              )}
              {showsOutput(state) && (
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap gap-x-3 text-xs">
                    {a.exitCode !== null && a.exitCode !== undefined && (
                      <span className={a.exitCode === 0 ? 'text-success' : 'font-semibold text-danger'}>
                        exit {a.exitCode}
                      </span>
                    )}
                    {a.error && <span className="break-all text-danger">error: {a.error}</span>}
                  </div>
                  {a.outputTail && (
                    <pre className="max-h-64 overflow-auto rounded-control border border-border bg-surface-muted p-2 font-mono text-xs whitespace-pre-wrap break-all text-fg">
                      {a.outputTail}
                    </pre>
                  )}
                </div>
              )}
              {cardErrors[a.id] && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger"
                >
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words">{cardErrors[a.id]}</span>
                  <button
                    type="button"
                    onClick={() => dismissCardError(a.id)}
                    aria-label="Dismiss"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control hover:bg-danger/10"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              )}
              {buttons.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {buttons.includes('approve') && (
                    <button
                      type="button"
                      disabled={busy !== undefined}
                      onClick={() => void decide(a, 'approve')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-control bg-success px-3 text-sm font-medium text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
                    >
                      {busy === 'approve' ? (
                        <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {busy === 'approve' ? 'Running…' : 'Approve & run'}
                    </button>
                  )}
                  {buttons.includes('confirm') && (
                    <button
                      type="button"
                      disabled={busy !== undefined}
                      onClick={() => void decide(a, 'confirm')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-control bg-danger px-3 text-sm font-medium text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
                    >
                      {busy === 'confirm' ? (
                        <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <TriangleAlert className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {busy === 'confirm' ? 'Running…' : 'Confirm & run'}
                    </button>
                  )}
                  {buttons.includes('reject') && (
                    <button
                      type="button"
                      disabled={busy !== undefined}
                      onClick={() => void decide(a, 'reject')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
                    >
                      {busy === 'reject' ? (
                        <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {busy === 'reject' ? 'Rejecting…' : 'Reject'}
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="flex w-full flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold text-fg">
          Actions <span className="font-normal text-fg-subtle tabular-nums">{data ? visible.length : ''}</span>
        </h2>
        <button
          type="button"
          onClick={refresh}
          aria-label="Refresh actions"
          title="Refresh"
          className="inline-flex h-9 w-9 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
        >
          <RotateCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div
        role="group"
        aria-label="Filter actions"
        className="flex gap-0.5 overflow-x-auto rounded-control border border-border bg-surface-muted p-0.5"
      >
        {FILTERS.map((f) => {
          const active = filter === f
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={active}
              className={`min-h-10 shrink-0 rounded-control px-2.5 text-xs capitalize md:min-h-8 ${
                active ? 'bg-surface font-medium text-fg shadow-sm ring-1 ring-border' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {f}
            </button>
          )
        })}
      </div>

      {roomId && (
        <div className="flex items-center gap-2 text-xs text-fg-subtle">
          <span>Scope</span>
          <button
            type="button"
            onClick={() => setScope((s) => (s === 'all' ? 'room' : 'all'))}
            aria-pressed={scope === 'room'}
            className={`inline-flex min-h-8 items-center rounded-full border px-2.5 text-xs ${
              scope === 'room'
                ? 'border-accent/40 bg-accent-soft font-medium text-accent'
                : 'border-border bg-surface text-fg-muted hover:text-fg'
            }`}
          >
            {scope === 'room' ? `this room (${roomId})` : 'all rooms'}
          </button>
        </div>
      )}

      {data && error && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning"
        >
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate" title={error}>
            Refresh failed - showing the last loaded list
          </span>
        </div>
      )}

      {body}
    </div>
  )
}

export default ActionQueue
