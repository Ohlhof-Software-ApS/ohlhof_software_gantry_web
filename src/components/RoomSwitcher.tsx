import { useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { FolderGit2, MessagesSquare, Plus, X } from 'lucide-react'
import type { Room } from '../api/types'
import { isGeneralRoom } from '../lib/rooms'
import { ErrorState, LoadingSkeleton } from './PanelStates'

/** Props of the room list: ordered rooms, selection, inline create and load state. */
export type RoomSwitcherProps = {
  rooms: Room[]
  selectedId: string
  onSelect: (id: string) => void
  onCreate: (name: string) => Promise<void>
  loading: boolean
  error: string | null
  onRetry: () => void
}

/** The display label of a room: `General` for the general room, else its workspace name. */
export function roomLabel(room: Room): string {
  if (room.kind === 'general') return 'General'
  return room.workspace || room.id
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}

/** Compact vertical room list for the sidebar and the phone drawer, with inline create-room. */
export default function RoomSwitcher(props: RoomSwitcherProps) {
  const { rooms, selectedId, onSelect, onCreate, loading, error, onRetry } = props
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const workspaceCount = rooms.filter((r) => !isGeneralRoom(r)).length

  function cancel() {
    setCreating(false)
    setName('')
    setCreateError(null)
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setBusy(true)
    setCreateError(null)
    try {
      await onCreate(trimmed)
      setCreating(false)
      setName('')
    } catch (err) {
      setCreateError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
  }

  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-2 p-2" aria-label="Rooms">
      <h2 className="px-2 pt-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">Rooms</h2>
      {error && <ErrorState message={error} onRetry={onRetry} />}
      {loading && workspaceCount === 0 ? (
        <LoadingSkeleton rows={3} />
      ) : (
        <ul className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
          {rooms.map((r) => {
            const active = r.id === selectedId
            const Icon = isGeneralRoom(r) ? MessagesSquare : FolderGit2
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onSelect(r.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm ${
                    active ? 'bg-accent-soft font-medium text-accent' : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{roomLabel(r)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {!loading && !error && workspaceCount === 0 && (
        <p className="px-2 text-xs text-fg-subtle">No workspace rooms yet. Create one with the workspace name below.</p>
      )}
      <div className="mt-auto border-t border-border pt-2">
        {creating ? (
          <form onSubmit={submit} className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={name}
                autoFocus
                disabled={busy}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="workspace name"
                aria-label="Workspace name of the new room"
                className="min-w-0 flex-1 rounded-control border border-border bg-surface px-2 py-1.5 text-sm text-fg placeholder:text-fg-subtle disabled:opacity-60"
              />
              <button
                type="button"
                onClick={cancel}
                aria-label="Cancel"
                className="inline-flex h-9 w-9 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <p className="px-1 text-xs text-fg-subtle">{busy ? 'Creating…' : 'Enter creates, Escape cancels'}</p>
            {createError && <p className="px-1 text-xs text-danger">{createError}</p>}
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex min-h-10 w-full items-center gap-2 rounded-control px-2 py-1.5 text-sm text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            New room
          </button>
        )}
      </div>
    </nav>
  )
}
