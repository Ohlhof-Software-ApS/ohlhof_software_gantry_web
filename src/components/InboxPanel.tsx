import { useEffect, useState } from 'react'
import { ApiError, getInbox } from '../api/client'
import type { InboxEscalation, RoomAction } from '../api/types'
import EscalationCard from './EscalationCard'

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'unauthorized – open settings and enter the token'
    if (err.status === 503) return `room store unavailable (${err.message})`
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/** Props of the inbox panel: the current room and a callback after an answer was proposed. */
export type InboxPanelProps = { roomId: string; onAnswered?: (action: RoomAction) => void }

/** Lists the waiting Gantry escalations; answers are only proposed as actions that still need approval. */
export function InboxPanel({ roomId, onAnswered }: InboxPanelProps) {
  const [items, setItems] = useState<InboxEscalation[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getInbox()
      .then((res) => {
        if (active) setItems(res.escalations ?? [])
      })
      .catch((err: unknown) => {
        if (active) setError(describeError(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reload])

  return (
    <div className="flex w-full flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">Waiting escalations ({items.length})</h2>
        <button
          type="button"
          onClick={() => setReload((v) => v + 1)}
          disabled={loading}
          className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300 disabled:opacity-50"
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {error && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
      {loading && items.length === 0 && <p className="text-sm text-neutral-500">loading…</p>}
      {!loading && !error && items.length === 0 && <p className="text-sm text-neutral-500">No waiting escalations</p>}
      {items.map((item) => (
        <EscalationCard key={item.id} item={item} roomId={roomId} onSubmitted={onAnswered} />
      ))}
    </div>
  )
}

export default InboxPanel
