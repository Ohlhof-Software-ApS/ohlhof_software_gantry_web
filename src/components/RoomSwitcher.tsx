import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Room } from '../api/types'

/** Props of the room switcher: the rooms, the selection and the add-room callback. */
export type RoomSwitcherProps = {
  rooms: Room[]
  selectedRoomId: string
  onSelect: (roomId: string) => void
  onAddRoom: (workspace: string) => void
  loading: boolean
  error: string | null
}

/** The display label of a room: `General` for the general room, else its workspace name. */
export function roomLabel(room: Room): string {
  if (room.kind === 'general') return 'General'
  return room.workspace || room.id
}

/** Switches between the general room and the workspace rooms (select on phones, pills on desktop). */
export default function RoomSwitcher(props: RoomSwitcherProps) {
  const { rooms, selectedRoomId, onSelect, onAddRoom, loading, error } = props
  const [name, setName] = useState('')

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    onAddRoom(trimmed)
    setName('')
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <select
        className="min-w-0 flex-1 rounded border border-neutral-300 bg-white px-2 py-1 text-sm lg:hidden"
        value={selectedRoomId}
        onChange={(e) => onSelect(e.target.value)}
        aria-label="Room"
      >
        {rooms.map((r) => (
          <option key={r.id} value={r.id}>
            {roomLabel(r)}
          </option>
        ))}
      </select>
      <div className="hidden min-w-0 flex-wrap gap-1 lg:flex">
        {rooms.map((r) => {
          const active = r.id === selectedRoomId
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelect(r.id)}
              className={`rounded-full px-3 py-1 text-sm ${
                active
                  ? 'bg-neutral-900 text-white'
                  : 'bg-neutral-200 text-neutral-800 hover:bg-neutral-300'
              }`}
              aria-pressed={active}
            >
              {roomLabel(r)}
            </button>
          )
        })}
      </div>
      <form onSubmit={submit} className="flex items-center gap-1">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="workspace"
          aria-label="Add workspace room"
          className="w-28 rounded border border-neutral-300 bg-white px-2 py-1 text-sm"
        />
        <button
          type="submit"
          className="rounded bg-neutral-200 px-2 py-1 text-sm hover:bg-neutral-300"
          aria-label="Add room"
        >
          +
        </button>
      </form>
      {loading && <span className="text-xs text-neutral-500">loading…</span>}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}
