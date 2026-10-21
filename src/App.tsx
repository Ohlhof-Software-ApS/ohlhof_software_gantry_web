import { useEffect, useMemo, useState } from 'react'
import { ensureRoom, listRooms } from './api/client'
import type { Room } from './api/types'
import { GENERAL_ROOM_ID } from './api/types'
import ChatPanel from './components/ChatPanel'
import { ReferenceContext } from './components/ProvenanceBadge'
import type { ProvenanceRef } from './components/ProvenanceBadge'
import ReferenceViewer from './components/ReferenceViewer'
import RoomSwitcher, { roomLabel } from './components/RoomSwitcher'
import SearchPanel from './components/SearchPanel'
import SettingsPanel from './components/SettingsPanel'

/** The side panels of the shell. */
export type SidePanel = 'inbox' | 'actions' | 'status' | 'search'

/** The view shown on phone width: the chat or one side panel. */
export type MobileView = 'chat' | SidePanel

const GENERAL_ROOM: Room = { id: GENERAL_ROOM_ID, kind: 'general', workspace: '', created: '' }

const SIDE_TABS: { id: SidePanel; label: string }[] = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'actions', label: 'Actions' },
  { id: 'status', label: 'Status' },
  { id: 'search', label: 'Search' },
]

function withGeneral(rooms: Room[]): Room[] {
  return rooms.some((r) => r.id === GENERAL_ROOM_ID) ? rooms : [GENERAL_ROOM, ...rooms]
}

function errorMessage(err: unknown): string {
  const status = (err as { status?: unknown } | null)?.status
  if (status === 401) return 'unauthorized – open settings and enter the token'
  if (err instanceof Error) return err.message
  return String(err)
}

/** The commando room shell: header with room switcher, conversation area and side panels. */
function App() {
  const [rooms, setRooms] = useState<Room[]>([GENERAL_ROOM])
  const [selectedRoomId, setSelectedRoomId] = useState<string>(GENERAL_ROOM_ID)
  const [roomsLoading, setRoomsLoading] = useState(false)
  const [roomsError, setRoomsError] = useState<string | null>(null)
  const [sidePanel, setSidePanel] = useState<SidePanel>('inbox')
  const [mobileView, setMobileView] = useState<MobileView>('chat')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [authVersion, setAuthVersion] = useState(0)
  const [reference, setReference] = useState<ProvenanceRef | null>(null)

  const referenceApi = useMemo(() => ({ open: (ref: ProvenanceRef) => setReference(ref) }), [])

  useEffect(() => {
    let cancelled = false
    setRoomsLoading(true)
    setRoomsError(null)
    listRooms()
      .then((res) => {
        if (cancelled) return
        const list = withGeneral(res.rooms ?? [])
        setRooms(list)
        setSelectedRoomId((prev) => (list.some((r) => r.id === prev) ? prev : GENERAL_ROOM_ID))
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setRooms((prev) => withGeneral(prev))
        setRoomsError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setRoomsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [authVersion])

  function addRoom(name: string) {
    setRoomsError(null)
    ensureRoom(name)
      .then((res) => {
        const room = res.room
        setRooms((prev) => withGeneral([...prev.filter((r) => r.id !== room.id), room]))
        setSelectedRoomId(room.id)
      })
      .catch((err: unknown) => setRoomsError(errorMessage(err)))
  }

  function chooseSide(panel: SidePanel) {
    setSidePanel(panel)
    setMobileView(panel)
  }

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? GENERAL_ROOM
  const activeSide: SidePanel = mobileView === 'chat' ? sidePanel : mobileView

  function renderSidePanel(panel: SidePanel) {
    switch (panel) {
      case 'inbox':
        return (
          /* SLOT inbox (WP 7: InboxPanel) */
          <div className="p-4 text-sm text-neutral-500">Inbox</div>
        )
      case 'actions':
        return (
          /* SLOT actions (WP 8: ActionQueue) */
          <div className="p-4 text-sm text-neutral-500">Actions</div>
        )
      case 'status':
        return (
          /* SLOT status (WP 8: StatusBoard) */
          <div className="p-4 text-sm text-neutral-500">Status</div>
        )
      case 'search':
        return <SearchPanel roomId={selectedRoomId} roomName={roomLabel(selectedRoom)} />
    }
  }

  const mobileTabs: { id: MobileView; label: string }[] = [{ id: 'chat', label: 'Chat' }, ...SIDE_TABS]

  return (
    <ReferenceContext.Provider value={referenceApi}>
      <div className="flex h-dvh flex-col bg-neutral-50 text-neutral-900">
        <header className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-white px-3 py-2">
          <h1 className="text-base font-semibold whitespace-nowrap">Gantry room</h1>
          <div className="min-w-0 flex-1">
            <RoomSwitcher
              rooms={rooms}
              selectedRoomId={selectedRoomId}
              onSelect={setSelectedRoomId}
              onAddRoom={addRoom}
              loading={roomsLoading}
              error={roomsError}
            />
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300"
          >
            Settings
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <main className={`${mobileView === 'chat' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col lg:flex`}>
            <ChatPanel key={`${selectedRoomId}-${authVersion}`} roomId={selectedRoomId} />
          </main>

          <aside
            className={`${mobileView !== 'chat' ? 'flex' : 'hidden'} min-h-0 w-full flex-col border-neutral-200 bg-white lg:flex lg:w-96 lg:border-l`}
          >
            <nav className="hidden border-b border-neutral-200 lg:flex">
              {SIDE_TABS.map((t) => {
                const active = t.id === sidePanel
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => chooseSide(t.id)}
                    className={`flex-1 px-2 py-2 text-sm ${
                      active ? 'border-b-2 border-neutral-900 font-semibold' : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              })}
            </nav>
            <div className="min-h-0 flex-1 overflow-y-auto">{renderSidePanel(activeSide)}</div>
          </aside>
        </div>

        <nav className="flex border-t border-neutral-200 bg-white lg:hidden">
          {mobileTabs.map((t) => {
            const active = t.id === mobileView
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => (t.id === 'chat' ? setMobileView('chat') : chooseSide(t.id))}
                className={`flex-1 px-1 py-3 text-xs ${active ? 'font-semibold text-neutral-900' : 'text-neutral-500'}`}
              >
                {t.label}
              </button>
            )
          })}
        </nav>

        <SettingsPanel
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => setAuthVersion((v) => v + 1)}
        />

        {reference && (
          <ReferenceViewer refValue={reference} roomId={selectedRoomId} onClose={() => setReference(null)} />
        )}
      </div>
    </ReferenceContext.Provider>
  )
}

export default App
