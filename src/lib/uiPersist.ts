/** The storage-like object the persistence helpers read and write (localStorage in the app). */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** The key prefix of every persisted UI value. */
export const UI_STORAGE_PREFIX = 'gantry.room.ui.'

/** A persisted view: the chat or one of the panel destinations. */
export type UiView = 'chat' | 'inbox' | 'actions' | 'status' | 'spend'

/** Every view in display order. */
export const UI_VIEWS: readonly UiView[] = ['chat', 'inbox', 'actions', 'status', 'spend']

const PANEL_KEY = `${UI_STORAGE_PREFIX}panelCollapsed`
const VIEW_KEY = `${UI_STORAGE_PREFIX}view`

function draftKey(roomId: string): string {
  return `${UI_STORAGE_PREFIX}draft.${roomId}`
}

function voiceKey(roomId: string): string {
  return `${UI_STORAGE_PREFIX}voice.${roomId}`
}

function read(storage: StorageLike | null | undefined, key: string): string | null {
  if (!storage) return null
  try {
    const v = storage.getItem(key)
    return typeof v === 'string' ? v : null
  } catch {
    return null
  }
}

function write(storage: StorageLike | null | undefined, key: string, value: string): void {
  if (!storage) return
  try {
    storage.setItem(key, value)
  } catch {
    // Storage unavailable: the value is simply not kept.
  }
}

function remove(storage: StorageLike | null | undefined, key: string): void {
  if (!storage) return
  try {
    storage.removeItem(key)
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/** True only when the panel was stored as collapsed (`'1'`); false by default. */
export function readPanelCollapsed(storage: StorageLike | null | undefined): boolean {
  return read(storage, PANEL_KEY) === '1'
}

/** Stores the panel collapsed flag as `'1'` or `'0'`; never throws. */
export function writePanelCollapsed(storage: StorageLike | null | undefined, collapsed: boolean): void {
  write(storage, PANEL_KEY, collapsed ? '1' : '0')
}

/** The stored active view, or null when missing or not an exact member of `UI_VIEWS`. */
export function readActiveView(storage: StorageLike | null | undefined): UiView | null {
  const raw = read(storage, VIEW_KEY)
  return raw !== null && (UI_VIEWS as readonly string[]).includes(raw) ? (raw as UiView) : null
}

/** Stores the active view; never throws. */
export function writeActiveView(storage: StorageLike | null | undefined, view: UiView): void {
  write(storage, VIEW_KEY, view)
}

/** The stored draft of a room, `''` when missing or for an empty room id. */
export function readDraft(storage: StorageLike | null | undefined, roomId: string): string {
  if (!roomId) return ''
  return read(storage, draftKey(roomId)) ?? ''
}

/** Stores the draft of a room unchanged, or removes it when blank; no-op for an empty room id. */
export function writeDraft(storage: StorageLike | null | undefined, roomId: string, text: string): void {
  if (!roomId) return
  if (text.trim() === '') remove(storage, draftKey(roomId))
  else write(storage, draftKey(roomId), text)
}

/** The trimmed stored voice of a room; null when missing, blank or not in `allowed`. */
export function readVoice(
  storage: StorageLike | null | undefined,
  roomId: string,
  allowed?: readonly string[],
): string | null {
  if (!roomId) return null
  const v = (read(storage, voiceKey(roomId)) ?? '').trim()
  if (v === '') return null
  if (allowed && !allowed.includes(v)) return null
  return v
}

/** Stores the last voice of a room (trimmed; blank removes it); no-op for an empty room id. */
export function writeVoice(storage: StorageLike | null | undefined, roomId: string, voice: string): void {
  if (!roomId) return
  const v = voice.trim()
  if (v === '') remove(storage, voiceKey(roomId))
  else write(storage, voiceKey(roomId), v)
}
