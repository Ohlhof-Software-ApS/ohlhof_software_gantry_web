import { defaultTimers } from './draftCommit'
import type { TimerApi } from './draftCommit'

/** The debounce delay in milliseconds of draft writes to storage. */
export const DRAFT_PERSIST_DELAY_MS = 500

/** A debounced, per-room, flushable writer of committed drafts. */
export interface DraftPersister {
  /** Remembers the latest text of a room and restarts that room's timer; never writes synchronously. */
  schedule(roomId: string, text: string): void
  /** Writes every pending room now, or only `roomId` when given. */
  flush(roomId?: string): void
  /** Drops the pending text and timer of a room without writing. */
  cancel(roomId: string): void
  /** Cancels the pending entry of a room and writes `text` immediately. */
  persistNow(roomId: string, text: string): void
  /** Room ids with a pending write. */
  pendingRooms(): string[]
}

type Entry = { text: string; handle: unknown }

/** Creates a draft persister; storage is reached only through `write`. */
export function createDraftPersister(opts: {
  write: (roomId: string, text: string) => void
  delayMs?: number
  timers?: TimerApi
}): DraftPersister {
  const delayMs = opts.delayMs ?? DRAFT_PERSIST_DELAY_MS
  const timers = opts.timers ?? defaultTimers
  const pending = new Map<string, Entry>()

  const drop = (roomId: string): Entry | undefined => {
    const e = pending.get(roomId)
    if (!e) return undefined
    timers.clearTimeout(e.handle)
    pending.delete(roomId)
    return e
  }

  return {
    schedule(roomId, text) {
      if (!roomId) return
      drop(roomId)
      const entry: Entry = { text, handle: null }
      entry.handle = timers.setTimeout(() => {
        if (pending.get(roomId) !== entry) return
        pending.delete(roomId)
        opts.write(roomId, entry.text)
      }, delayMs)
      pending.set(roomId, entry)
    },
    flush(roomId) {
      const ids = roomId !== undefined ? [roomId] : [...pending.keys()]
      for (const id of ids) {
        const e = drop(id)
        if (e) opts.write(id, e.text)
      }
    },
    cancel(roomId) {
      drop(roomId)
    },
    persistNow(roomId, text) {
      if (!roomId) return
      drop(roomId)
      opts.write(roomId, text)
    },
    pendingRooms: () => [...pending.keys()],
  }
}
