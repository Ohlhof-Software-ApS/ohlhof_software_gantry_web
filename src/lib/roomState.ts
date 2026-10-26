/** The UI state of one room: draft, pending answer card, in-flight stream id, scroll position and last voice. */
export interface RoomChat<C> {
  draft: string
  card: C | null
  streamId: string | null
  scrollTop: number | null
  atBottom: boolean
  voice: string | null
}

/** The UI state of every visited room plus the selected room id. */
export interface RoomChatsState<C> {
  selectedRoomId: string
  rooms: Readonly<Record<string, RoomChat<C>>>
}

/** Events of the per-room chat reducer; every event except `selectRoom` names the room it belongs to. */
export type RoomChatsEvent<C> =
  | { type: 'selectRoom'; roomId: string }
  | { type: 'setDraft'; roomId: string; text: string }
  | { type: 'streamStart'; roomId: string; streamId: string; card: C }
  | { type: 'streamUpdate'; roomId: string; streamId: string; update: (card: C) => C }
  | { type: 'streamEnd'; roomId: string; streamId: string; keepCard: boolean }
  | { type: 'dismissCard'; roomId: string }
  | { type: 'saveScroll'; roomId: string; scrollTop: number; atBottom: boolean }
  | { type: 'setVoice'; roomId: string; voice: string }

/** A fresh room entry: empty draft, no card or stream, start at the bottom, no voice. */
export function emptyRoomChat<C>(): RoomChat<C> {
  return { draft: '', card: null, streamId: null, scrollTop: null, atBottom: true, voice: null }
}

/** The initial state with `selectedRoomId` selected and persisted drafts and voices seeded per room. */
export function initialRoomChats<C>(
  selectedRoomId: string,
  seed?: Record<string, { draft?: string; voice?: string | null }>,
): RoomChatsState<C> {
  const rooms: Record<string, RoomChat<C>> = {}
  if (seed) {
    for (const [id, s] of Object.entries(seed)) {
      if (!id) continue
      rooms[id] = { ...emptyRoomChat<C>(), draft: s?.draft ?? '', voice: s?.voice ?? null }
    }
  }
  return { selectedRoomId, rooms }
}

function hasRoom<C>(state: RoomChatsState<C>, roomId: string): boolean {
  return Object.prototype.hasOwnProperty.call(state.rooms, roomId)
}

/** The stored entry of `roomId`, or an empty entry when missing (state is not changed). */
export function roomChat<C>(state: RoomChatsState<C>, roomId: string): RoomChat<C> {
  return hasRoom(state, roomId) ? state.rooms[roomId] : emptyRoomChat<C>()
}

/** True when `roomId` has a stream in flight. */
export function isStreaming<C>(state: RoomChatsState<C>, roomId: string): boolean {
  return roomChat(state, roomId).streamId !== null
}

function updateRoom<C>(
  state: RoomChatsState<C>,
  roomId: string,
  fn: (r: RoomChat<C>) => RoomChat<C>,
): RoomChatsState<C> {
  const current = roomChat(state, roomId)
  const next = fn(current)
  if (next === current) return state
  return { selectedRoomId: state.selectedRoomId, rooms: { ...state.rooms, [roomId]: next } }
}

/** The pure per-room reducer: a switch changes only the selected id, every other event touches only its own room and stale streams are ignored. */
export function reduceRoomChats<C>(state: RoomChatsState<C>, event: RoomChatsEvent<C>): RoomChatsState<C> {
  switch (event.type) {
    case 'selectRoom':
      if (event.roomId === state.selectedRoomId) return state
      return { selectedRoomId: event.roomId, rooms: state.rooms }
    case 'setDraft':
      return updateRoom(state, event.roomId, (r) => (r.draft === event.text ? r : { ...r, draft: event.text }))
    case 'streamStart':
      return updateRoom(state, event.roomId, (r) => ({ ...r, card: event.card, streamId: event.streamId, draft: '' }))
    case 'streamUpdate':
      return updateRoom(state, event.roomId, (r) => {
        if (r.streamId !== event.streamId || r.card === null) return r
        const card = event.update(r.card)
        return card === r.card ? r : { ...r, card }
      })
    case 'streamEnd':
      return updateRoom(state, event.roomId, (r) => {
        if (r.streamId !== event.streamId) return r
        return { ...r, streamId: null, card: event.keepCard ? r.card : null }
      })
    case 'dismissCard':
      return updateRoom(state, event.roomId, (r) => (r.card === null ? r : { ...r, card: null }))
    case 'saveScroll':
      return updateRoom(state, event.roomId, (r) =>
        r.scrollTop === event.scrollTop && r.atBottom === event.atBottom
          ? r
          : { ...r, scrollTop: event.scrollTop, atBottom: event.atBottom },
      )
    case 'setVoice':
      return updateRoom(state, event.roomId, (r) => (r.voice === event.voice ? r : { ...r, voice: event.voice }))
  }
}
