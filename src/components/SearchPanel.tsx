import { useContext, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, searchRoom } from '../api/client'
import type { SearchHit } from '../api/types'
import { ReferenceContext } from './ProvenanceBadge'

type Scope = 'room' | 'all'

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'unauthorized – open settings and enter the token'
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/** Props of the search panel; `roomName` is an optional display label of the current room. */
export type SearchPanelProps = { roomId: string; roomName?: string }

/** Full-text search over the current room or all rooms; turn hits can be opened in the reference viewer. */
export function SearchPanel({ roomId, roomName }: SearchPanelProps) {
  const ctx = useContext(ReferenceContext)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<Scope>('room')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hits, setHits] = useState<SearchHit[] | null>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const q = query.trim()
    if (!q || pending) return
    setPending(true)
    setError(null)
    try {
      const res = await searchRoom(q, { room: scope === 'room' ? roomId : undefined, limit: 20 })
      setHits(res.hits ?? [])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  const scopeButton = (s: Scope, label: string) => (
    <button
      type="button"
      onClick={() => setScope(s)}
      aria-pressed={scope === s}
      className={`flex-1 px-2 py-1 text-xs ${scope === s ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="flex flex-col gap-3 p-3">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the room memory"
            aria-label="Search query"
            className="min-w-0 flex-1 rounded border border-neutral-300 px-2 py-1 text-sm"
          />
          <button
            type="submit"
            disabled={pending || !query.trim()}
            className="rounded bg-neutral-900 px-3 py-1 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            {pending ? 'Searching…' : 'Search'}
          </button>
        </div>
        <div className="flex overflow-hidden rounded border border-neutral-300">
          {scopeButton('room', roomName ? `This room (${roomName})` : 'This room')}
          {scopeButton('all', 'All rooms')}
        </div>
      </form>

      {error && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
      {hits && hits.length === 0 && !pending && <p className="text-sm text-neutral-500">No hits.</p>}
      {hits && hits.length > 0 && (
        <ul className="flex flex-col gap-2">
          {hits.map((h) => {
            const turnId = typeof h.turnId === 'number' && h.turnId > 0 ? h.turnId : null
            return (
              <li key={`${h.kind}-${h.id}`} className="rounded border border-neutral-200 px-2 py-1">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
                  <span className="rounded bg-neutral-200 px-1 font-semibold text-neutral-700">{h.kind}</span>
                  <span>{h.roomId}</span>
                  <span>{h.day ? h.day : h.created}</span>
                  <span>score {Number(h.score).toFixed(2)}</span>
                  {turnId !== null && (
                    <button
                      type="button"
                      disabled={!ctx}
                      onClick={() => ctx?.open({ kind: 'verbatim', turnId, label: 'verbatim t' + turnId })}
                      className="ml-auto rounded bg-sky-100 px-2 text-sky-800 hover:bg-sky-200 disabled:opacity-50"
                    >
                      open t{turnId}
                    </button>
                  )}
                </div>
                <div className="line-clamp-6 whitespace-pre-wrap break-words text-sm">{h.text}</div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default SearchPanel
