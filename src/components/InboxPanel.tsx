import { useCallback, useEffect, useState } from 'react'
import { Inbox, RotateCw, TriangleAlert } from 'lucide-react'
import { getInbox } from '../api/client'
import type { InboxEscalation, RoomAction } from '../api/types'
import { inboxBadgeCount } from '../lib/manualTasks'
import EscalationCard from './EscalationCard'
import ManualTaskList from './ManualTaskList'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Props of the inbox panel: current room, an external refresh key, a callback after an answer was proposed and the count report. */
export type InboxPanelProps = {
  roomId: string
  refreshKey?: number
  onAnswered?: (action: RoomAction) => void
  onCount?: (n: number) => void
}

/** Lists the open manual tasks of finished runs and the waiting Gantry escalations; answers are only proposed as actions that still need approval. The count report sums waiting escalations and open manual tasks. */
export function InboxPanel({ roomId, refreshKey = 0, onAnswered, onCount }: InboxPanelProps) {
  const [items, setItems] = useState<InboxEscalation[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [manualOpen, setManualOpen] = useState(0)

  const onManualCount = useCallback((n: number) => setManualOpen(n), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    getInbox()
      .then((res) => {
        if (!active) return
        setItems(res.escalations ?? [])
        setError(null)
      })
      .catch((err: unknown) => {
        if (active) setError(messageOf(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reload, refreshKey])

  useEffect(() => {
    if (items) onCount?.(inboxBadgeCount(items.length, manualOpen))
  }, [items, manualOpen, onCount])

  function submitted(action: RoomAction) {
    onAnswered?.(action)
    setReload((v) => v + 1)
  }

  const retry = () => setReload((v) => v + 1)

  let body
  if (items === null && error) body = <ErrorState message={error} onRetry={retry} />
  else if (items === null) body = <LoadingSkeleton rows={3} />
  else if (items.length === 0)
    body = <EmptyState icon={Inbox} title="Inbox is clear" hint="Runs that need your decision appear here." />
  else
    body = (
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <EscalationCard key={item.id} item={item} roomId={roomId} onSubmitted={submitted} />
        ))}
      </div>
    )

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 p-3">
      <ManualTaskList refreshKey={refreshKey} onCount={onManualCount} />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-sm font-semibold text-fg">
            Waiting escalations{' '}
            <span className="font-normal text-fg-subtle tabular-nums">{items ? items.length : ''}</span>
          </h2>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            aria-label="Refresh inbox"
            title="Refresh"
            className="inline-flex h-9 w-9 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed"
          >
            <RotateCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        {items !== null && error && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning"
          >
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate" title={error}>
              Refresh failed - showing the last loaded inbox
            </span>
            <button
              type="button"
              onClick={retry}
              className="shrink-0 rounded-control px-1 font-medium underline underline-offset-2 hover:opacity-80"
            >
              Retry
            </button>
          </div>
        )}
        {body}
      </div>
    </div>
  )
}

export default InboxPanel
