import { useContext, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Search, X } from 'lucide-react'
import { searchRoom } from '../api/client'
import type { SearchHit } from '../api/types'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'
import { ReferenceContext } from './ProvenanceBadge'

type Scope = 'room' | 'all'

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function timeOf(raw: string): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

/** Props of the search panel; `roomName` labels the current room, `onClose` adds a header with a close button. */
export type SearchPanelProps = { roomId: string; roomName?: string; onClose?: () => void }

/** Full-text search over the current room or all rooms; turn hits can be opened in the reference viewer. */
export function SearchPanel({ roomId, roomName, onClose }: SearchPanelProps) {
  const ctx = useContext(ReferenceContext)
  const [query, setQuery] = useState('')
  const [lastQuery, setLastQuery] = useState('')
  const [scope, setScope] = useState<Scope>('room')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const seqRef = useRef(0)

  async function run(q: string, s: Scope) {
    const seq = ++seqRef.current
    setPending(true)
    setError(null)
    setLastQuery(q)
    try {
      const res = await searchRoom(q, { room: s === 'room' ? roomId : undefined, limit: 20 })
      if (seq !== seqRef.current) return
      setHits(res.hits ?? [])
    } catch (err) {
      if (seq !== seqRef.current) return
      setError(messageOf(err))
    } finally {
      if (seq === seqRef.current) setPending(false)
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    void run(q, scope)
  }

  function chooseScope(s: Scope) {
    if (s === scope) return
    setScope(s)
    if (lastQuery) void run(lastQuery, s)
  }

  const scopeButton = (s: Scope, label: string) => (
    <button
      type="button"
      onClick={() => chooseScope(s)}
      aria-pressed={scope === s}
      className={`min-h-10 min-w-0 flex-1 truncate rounded-control px-2.5 text-xs md:min-h-8 ${
        scope === s ? 'bg-surface font-medium text-fg shadow-sm ring-1 ring-border' : 'text-fg-muted hover:text-fg'
      }`}
    >
      {label}
    </button>
  )

  let body
  if (pending) body = <LoadingSkeleton rows={4} />
  else if (error)
    body = <ErrorState message={error} onRetry={lastQuery ? () => void run(lastQuery, scope) : undefined} />
  else if (hits === null)
    body = (
      <EmptyState
        icon={Search}
        title="Search the room memory"
        hint="Turns, summaries and journals. Type a few words and press Enter."
      />
    )
  else if (hits.length === 0)
    body = (
      <EmptyState
        icon={Search}
        title={`No hits for "${lastQuery}"`}
        hint={scope === 'room' ? 'Try other words or search all rooms.' : 'Try other words.'}
      />
    )
  else
    body = (
      <ul className="flex flex-col gap-2">
        {hits.map((h) => {
          const turnId = typeof h.turnId === 'number' && h.turnId > 0 ? h.turnId : null
          return (
            <li key={`${h.kind}-${h.id}`} className="rounded-card border border-border bg-surface px-3 py-2">
              <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
                <span className="rounded-badge bg-surface-muted px-1.5 font-medium text-fg-muted">{h.kind}</span>
                <span className="font-mono">{h.roomId}</span>
                <span>{h.day ? h.day : timeOf(h.created)}</span>
                <span className="tabular-nums">score {Number(h.score).toFixed(2)}</span>
                {turnId !== null && (
                  <button
                    type="button"
                    disabled={!ctx}
                    onClick={() => ctx?.open({ kind: 'verbatim', turnId, label: 'verbatim t' + turnId })}
                    className="ml-auto inline-flex min-h-8 items-center rounded-control px-2 font-mono text-accent hover:bg-accent-soft disabled:opacity-50"
                  >
                    open t{turnId}
                  </button>
                )}
              </div>
              <div className="line-clamp-6 text-sm leading-relaxed whitespace-pre-wrap break-words text-fg">{h.text}</div>
            </li>
          )
        })}
      </ul>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {onClose && (
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
          <Search className="h-4 w-4 text-fg-subtle" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="flex-1 text-sm font-semibold text-fg">Search</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex h-9 w-9 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
      <form onSubmit={submit} className="flex shrink-0 flex-col gap-2 border-b border-border p-3">
        <div className="flex gap-2">
          <input
            type="search"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the room memory"
            aria-label="Search query"
            className="min-h-10 min-w-0 flex-1 rounded-control border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={pending || !query.trim()}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-control bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Search
          </button>
        </div>
        <div role="group" aria-label="Search scope" className="flex gap-0.5 rounded-control border border-border bg-surface-muted p-0.5">
          {scopeButton('room', roomName ? `This room (${roomName})` : 'This room')}
          {scopeButton('all', 'All rooms')}
        </div>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">{body}</div>
    </div>
  )
}

export default SearchPanel
