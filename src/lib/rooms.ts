import type { Room } from '../api/types'
import { GENERAL_ROOM_ID } from '../api/types'

/** True for the general room (by id or kind). */
export function isGeneralRoom(room: Room): boolean {
  return room.id === GENERAL_ROOM_ID || room.kind === 'general'
}

/** Orders rooms for the sidebar: deduplicated, workspace rooms first in input order, general last (fallback appended when missing). */
export function orderRooms(rooms: readonly Room[], fallbackGeneral?: Room): Room[] {
  const seen = new Set<string>()
  const workspace: Room[] = []
  let general: Room | null = null
  for (const room of rooms) {
    if (seen.has(room.id)) continue
    seen.add(room.id)
    if (isGeneralRoom(room)) {
      if (general === null) general = room
    } else {
      workspace.push(room)
    }
  }
  if (general === null && fallbackGeneral) general = fallbackGeneral
  return general === null ? workspace : [...workspace, general]
}
