import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Coins,
  Inbox,
  ListChecks,
  Menu,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Search,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  ensureRoom,
  getInbox,
  getStatus,
  isUnauthorized,
  listActions,
  listManualTasks,
  listRooms,
  onRequestSucceeded,
  onUnauthorized,
} from './api/client'
import type { Room } from './api/types'
import { GENERAL_ROOM_ID } from './api/types'
import { ActionQueue } from './components/ActionQueue'
import ChatPanel from './components/ChatPanel'
import ErrorBanner from './components/ErrorBanner'
import InboxPanel from './components/InboxPanel'
import { ReferenceContext } from './components/ProvenanceBadge'
import type { ProvenanceRef } from './components/ProvenanceBadge'
import ReferenceViewer from './components/ReferenceViewer'
import RoomSwitcher, { roomLabel } from './components/RoomSwitcher'
import SearchPanel from './components/SearchPanel'
import SignInScreen from './components/SignInScreen'
import SpendPanel from './components/SpendPanel'
import { StatusBoard } from './components/StatusBoard'
import ThemeToggle from './components/ThemeToggle'
import { usePolling } from './hooks/usePolling'
import { useRoomChats } from './hooks/useRoomChats'
import { badgeState, badgeTitle } from './lib/countBadge'
import { reduceBanner } from './lib/errorBanner'
import type { BannerEvent, BannerState } from './lib/errorBanner'
import { countOpen, inboxBadgeCount } from './lib/manualTasks'
import { orderRooms } from './lib/rooms'
import { readActiveView, readPanelCollapsed, writeActiveView, writePanelCollapsed } from './lib/uiPersist'
import type { StorageLike } from './lib/uiPersist'

/** The tabs of the right panel. */
export type SidePanel = 'inbox' | 'actions' | 'status' | 'spend'

/** The full-screen destination shown below the desktop breakpoint: the chat or one panel. */
export type MobileView = 'chat' | SidePanel

const GENERAL_ROOM: Room = { id: GENERAL_ROOM_ID, kind: 'general', workspace: '', created: '' }

const COUNT_POLL_MS = 15000

const ACTIVE_RUN_STATUSES = new Set<string>(['queued', 'running', 'waiting_human'])

const PANEL_TABS: { id: SidePanel; label: string; icon: LucideIcon }[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'actions', label: 'Actions', icon: ListChecks },
  { id: 'status', label: 'Status', icon: Activity },
  { id: 'spend', label: 'Spend', icon: Coins },
]

const ICON_BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg'

const BADGE_BASE =
  'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums'

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}

// localStorage, or null when it is missing or access throws (private mode, blocked storage).
function uiStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function initialView(): MobileView {
  return readActiveView(uiStorage()) ?? 'chat'
}

// The inbox badge count: waiting escalations plus open manual tasks; a failed escalation fetch rejects (badge failure), a failed manual-task fetch counts as 0.
async function loadInboxCount(): Promise<number> {
  const [inbox, openTasks] = await Promise.all([
    getInbox(),
    listManualTasks()
      .then((res) => countOpen(Array.isArray(res.tasks) ? res.tasks : []))
      .catch(() => 0),
  ])
  return inboxBadgeCount((inbox.escalations ?? []).length, openTasks)
}

// A count badge built on lib/countBadge: hidden at 0, a failure or unknown marker instead of a false 0.
function CountBadge({ count, failed }: { count: number | undefined; failed: boolean }) {
  const state = badgeState(count, failed)
  const title = badgeTitle(state)
  if (state.kind === 'hidden') {
    return (
      <span aria-hidden="true" className={`${BADGE_BASE} invisible`}>
        0
      </span>
    )
  }
  if (state.kind === 'count') {
    return <span className={`${BADGE_BASE} bg-accent text-accent-fg`}>{state.text}</span>
  }
  if (state.kind === 'error') {
    return (
      <span title={title} aria-label={title} className={`${BADGE_BASE} bg-danger/15 text-danger`}>
        !
      </span>
    )
  }
  return (
    <span title={title} aria-label={title} className={`${BADGE_BASE} bg-surface-muted text-fg-subtle`}>
      —
    </span>
  )
}

/** The commando room shell: a fixed 100dvh app shell with header, room sidebar or drawer, conversation, tabbed right panel, mobile bottom bar and sign-in gate. */
function App() {
  const [rooms, setRooms] = useState<Room[]>([GENERAL_ROOM])
  const [roomsLoading, setRoomsLoading] = useState(false)
  const [roomsError, setRoomsError] = useState<string | null>(null)
  const [selectedRoomId, setSelectedRoomId] = useState<string>(GENERAL_ROOM_ID)
  const [banner, setBanner] = useState<BannerState>(null)
  const [unauthorized, setUnauthorized] = useState(false)
  const [authVersion, setAuthVersion] = useState(0)
  const [mobileView, setMobileView] = useState<MobileView>(initialView)
  const [panelTab, setPanelTab] = useState<SidePanel>(() => {
    const v = initialView()
    return v === 'chat' ? 'inbox' : v
  })
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(() => readPanelCollapsed(uiStorage()))
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [referenceRef, setReferenceRef] = useState<ProvenanceRef | null>(null)
  const [inboxRefreshKey, setInboxRefreshKey] = useState(0)
  const [reportedCounts, setReportedCounts] = useState<Partial<Record<SidePanel, number>>>({})
  const loadSeq = useRef(0)

  const chats = useRoomChats(GENERAL_ROOM_ID)
  const selectChatRoom = chats.selectRoom

  const referenceApi = useMemo(() => ({ open: (ref: ProvenanceRef) => setReferenceRef(ref) }), [])

  const dispatchBanner = useCallback((event: BannerEvent) => {
    setBanner((s) => reduceBanner(s, event))
  }, [])

  const reportCount = useCallback((tab: SidePanel, n: number) => {
    setReportedCounts((r) => (r[tab] === n ? r : { ...r, [tab]: n }))
  }, [])
  const onInboxCount = useCallback((n: number) => reportCount('inbox', n), [reportCount])
  const onActionsCount = useCallback((n: number) => reportCount('actions', n), [reportCount])
  const onStatusCount = useCallback((n: number) => reportCount('status', n), [reportCount])

  useEffect(() => onUnauthorized(() => setUnauthorized(true)), [])

  useEffect(() => onRequestSucceeded(() => dispatchBanner({ type: 'success' })), [dispatchBanner])

  useEffect(() => {
    writePanelCollapsed(uiStorage(), panelCollapsed)
  }, [panelCollapsed])

  // The chat state follows the selected room once it is known (and again after a sign-in); loads only what that room lacks.
  useEffect(() => {
    selectChatRoom(selectedRoomId)
  }, [selectedRoomId, authVersion, selectChatRoom])

  const loadRooms = useCallback((): Promise<void> => {
    const seq = ++loadSeq.current
    setRoomsLoading(true)
    setRoomsError(null)
    return listRooms()
      .then((res) => {
        if (seq !== loadSeq.current) return
        const list = orderRooms(res.rooms ?? [], GENERAL_ROOM)
        setRooms(list)
        setSelectedRoomId((prev) => (list.some((r) => r.id === prev) ? prev : GENERAL_ROOM_ID))
        dispatchBanner({ type: 'success' })
      })
      .catch((err: unknown) => {
        if (seq !== loadSeq.current) return
        const msg = messageOf(err)
        setRoomsError(msg)
        if (!isUnauthorized(err)) dispatchBanner({ type: 'error', message: `Rooms could not be loaded: ${msg}` })
      })
      .finally(() => {
        if (seq === loadSeq.current) setRoomsLoading(false)
      })
  }, [dispatchBanner])

  useEffect(() => {
    void loadRooms()
  }, [authVersion, loadRooms])

  const inboxCount = usePolling(
    () => (unauthorized ? Promise.resolve(null) : loadInboxCount()),
    COUNT_POLL_MS,
    [authVersion, unauthorized],
  )
  const actionsCount = usePolling(
    () => (unauthorized ? Promise.resolve(null) : listActions({ status: 'proposed' })),
    COUNT_POLL_MS,
    [authVersion, unauthorized],
  )
  const statusCount = usePolling(
    () => (unauthorized ? Promise.resolve(null) : getStatus()),
    COUNT_POLL_MS,
    [authVersion, unauthorized],
  )
  const refreshInboxCount = inboxCount.refresh
  const refreshActionsCount = actionsCount.refresh

  const polledCounts: Record<SidePanel, number | undefined> = {
    inbox: typeof inboxCount.data === 'number' ? inboxCount.data : undefined,
    actions: actionsCount.data ? (actionsCount.data.actions ?? []).length : undefined,
    status: statusCount.data
      ? (statusCount.data.runs ?? []).filter((r) => ACTIVE_RUN_STATUSES.has(r.status)).length
      : undefined,
    spend: undefined,
  }
  const pollFailed: Record<SidePanel, boolean> = {
    inbox: !!inboxCount.error,
    actions: !!actionsCount.error,
    status: !!statusCount.error,
    spend: false,
  }

  // The badge input of a tab: the active panel's own report wins, else the polled value and its failure; spend has no count.
  function badgeInput(tab: SidePanel): { count: number | undefined; failed: boolean } | null {
    if (tab === 'spend') return null
    const reported = tab === panelTab ? reportedCounts[tab] : undefined
    if (reported !== undefined) return { count: reported, failed: false }
    return { count: polledCounts[tab], failed: pollFailed[tab] }
  }

  useEffect(() => {
    if (unauthorized) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
        setDrawerOpen(false)
        return
      }
      if (e.key === 'Escape') {
        setSearchOpen(false)
        setDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [unauthorized])

  function selectRoom(id: string) {
    dispatchBanner({ type: 'roomSwitch', roomId: id })
    chats.selectRoom(id)
    setSelectedRoomId(id)
    setDrawerOpen(false)
    setSearchOpen(false)
    setMobileView('chat')
  }

  async function createRoom(name: string): Promise<void> {
    try {
      const res = await ensureRoom(name)
      const room = res.room
      dispatchBanner({ type: 'success' })
      await loadRooms()
      setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : orderRooms([...prev, room], GENERAL_ROOM)))
      selectRoom(room.id)
    } catch (err) {
      if (!isUnauthorized(err)) dispatchBanner({ type: 'error', message: `Room could not be created: ${messageOf(err)}` })
      throw err
    }
  }

  function signedIn() {
    setUnauthorized(false)
    dispatchBanner({ type: 'dismiss' })
    setAuthVersion((v) => v + 1)
  }

  function choosePanel(tab: SidePanel) {
    setPanelTab(tab)
    setMobileView(tab)
    writeActiveView(uiStorage(), tab)
  }

  function chooseChat() {
    setMobileView('chat')
    writeActiveView(uiStorage(), 'chat')
  }

  function actionDecided() {
    setInboxRefreshKey((k) => k + 1)
    refreshInboxCount()
    refreshActionsCount()
  }

  function renderPanel(tab: SidePanel) {
    switch (tab) {
      case 'inbox':
        return (
          <InboxPanel
            key={`inbox-${authVersion}`}
            roomId={selectedRoomId}
            refreshKey={inboxRefreshKey}
            onAnswered={() => refreshActionsCount()}
            onCount={onInboxCount}
          />
        )
      case 'actions':
        return (
          <ActionQueue
            key={`actions-${authVersion}`}
            roomId={selectedRoomId}
            onDecided={actionDecided}
            onCount={onActionsCount}
          />
        )
      case 'status':
        return <StatusBoard key={`status-${authVersion}`} onCount={onStatusCount} />
      case 'spend':
        return <SpendPanel key={`spend-${authVersion}`} />
    }
  }

  if (unauthorized) {
    return (
      <div className="scroll-y h-dvh">
        <SignInScreen onSignedIn={signedIn} message="Your session needs the room token." />
      </div>
    )
  }

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? GENERAL_ROOM
  const panelVisibleMobile = mobileView !== 'chat'

  const roomList = (
    <RoomSwitcher
      rooms={rooms}
      selectedId={selectedRoomId}
      onSelect={selectRoom}
      onCreate={createRoom}
      loading={roomsLoading}
      error={roomsError}
      onRetry={() => void loadRooms()}
    />
  )

  return (
    <ReferenceContext.Provider value={referenceApi}>
      <div className="flex h-dvh flex-col overflow-hidden bg-bg text-fg">
        <header className="z-20 box-content flex h-12 shrink-0 items-center gap-2 border-b border-border bg-surface pt-[env(safe-area-inset-top)] pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))] md:pr-[max(0.75rem,env(safe-area-inset-right))] md:pl-[max(0.75rem,env(safe-area-inset-left))]">
          <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Open rooms" className={`${ICON_BUTTON} md:hidden`}>
            <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <h1 className="text-sm font-semibold whitespace-nowrap">Gantry</h1>
          <span className="text-fg-subtle" aria-hidden="true">
            /
          </span>
          <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">{roomLabel(selectedRoom)}</span>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search (Ctrl+K)"
            title="Search (Ctrl/Cmd+K)"
            className={ICON_BUTTON}
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setPanelCollapsed((c) => !c)}
            aria-label="Collapse side panel"
            aria-pressed={panelCollapsed}
            title={panelCollapsed ? 'Show side panel' : 'Hide side panel'}
            className={`${ICON_BUTTON} hidden md:inline-flex`}
          >
            {panelCollapsed ? (
              <PanelRightOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelRightClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </header>

        <ErrorBanner
          message={banner?.message ?? null}
          onDismiss={() => dispatchBanner({ type: 'dismiss' })}
          onRetry={roomsError ? () => void loadRooms() : undefined}
        />

        <div className="flex min-h-0 flex-1 overflow-hidden pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
          <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface md:flex">{roomList}</aside>

          <main className={`${panelVisibleMobile ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-1 flex-col md:flex`}>
            <ChatPanel key={authVersion} roomId={selectedRoomId} chats={chats} />
          </main>

          <section
            aria-label="Side panel"
            className={`${panelVisibleMobile ? 'flex' : 'hidden'} ${
              panelCollapsed ? 'md:hidden' : 'md:flex'
            } min-h-0 w-full min-w-0 flex-col bg-surface md:w-96 md:shrink-0 md:border-l md:border-border`}
          >
            <div role="tablist" aria-label="Panels" className="scroll-x hidden shrink-0 border-b border-border px-1 md:flex">
              {PANEL_TABS.map((t) => {
                const active = t.id === panelTab
                const Icon = t.icon
                const badge = badgeInput(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => choosePanel(t.id)}
                    className={`flex min-h-10 flex-auto shrink-0 items-center justify-center gap-1.5 border-b-2 px-2.5 py-2 text-sm whitespace-nowrap ${
                      active ? 'border-accent font-medium text-fg' : 'border-transparent text-fg-muted hover:text-fg'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    {t.label}
                    {badge && <CountBadge count={badge.count} failed={badge.failed} />}
                  </button>
                )
              })}
            </div>
            <div className="scroll-y min-h-0 flex-1">{renderPanel(panelTab)}</div>
          </section>
        </div>

        <nav
          aria-label="Views"
          className="z-20 flex shrink-0 border-t border-border bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden"
        >
          <button
            type="button"
            onClick={chooseChat}
            aria-current={mobileView === 'chat' ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${
              mobileView === 'chat' ? 'font-medium text-accent' : 'text-fg-muted'
            }`}
          >
            <MessageSquare className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            Chat
          </button>
          {PANEL_TABS.map((t) => {
            const active = mobileView === t.id
            const Icon = t.icon
            const badge = badgeInput(t.id)
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => choosePanel(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${
                  active ? 'font-medium text-accent' : 'text-fg-muted'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                {t.label}
                {badge && (
                  <span className="absolute top-1 left-1/2 ml-2">
                    <CountBadge count={badge.count} failed={badge.failed} />
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {drawerOpen && (
          <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Rooms">
            <button
              type="button"
              aria-label="Close rooms"
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 h-full w-full bg-black/40"
            />
            <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] shadow-xl">
              <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-2">
                <span className="px-1 text-sm font-semibold">Gantry</span>
                <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close" className={ICON_BUTTON}>
                  <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
              {roomList}
            </div>
          </div>
        )}

        {searchOpen && (
          <div
            className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/40 md:items-start md:p-6 md:pt-[10vh]"
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            onClick={() => setSearchOpen(false)}
          >
            <div
              className="flex h-full w-full flex-col bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] shadow-xl md:h-auto md:max-h-[80vh] md:max-w-2xl md:rounded-panel md:border md:border-border md:p-0"
              onClick={(e) => e.stopPropagation()}
            >
              <SearchPanel
                roomId={selectedRoomId}
                roomName={roomLabel(selectedRoom)}
                onClose={() => setSearchOpen(false)}
              />
            </div>
          </div>
        )}

        {referenceRef && (
          <ReferenceViewer refValue={referenceRef} roomId={selectedRoomId} onClose={() => setReferenceRef(null)} />
        )}
      </div>
    </ReferenceContext.Provider>
  )
}

export default App
