import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent } from 'react'
import { ArrowDown, LoaderCircle, MessagesSquare, TriangleAlert, X } from 'lucide-react'
import { MAX_IMAGES_PER_TURN } from '../api/client'
import type { Turn } from '../api/types'
import type { PendingCard, RoomChats } from '../hooks/useRoomChats'
import { INITIAL_AUTO_SCROLL, NEAR_BOTTOM_PX, isAtBottom, reduceAutoScroll, restoreScrollTop, shouldFollow } from '../lib/autoScroll'
import type { AutoScrollEvent, AutoScrollState, ScrollMetrics } from '../lib/autoScroll'
import { addImages, base64FromDataUrl, imagesAfterStreamStart } from '../lib/composerImages'
import type { ComposerImage } from '../lib/composerImages'
import { isTouchDevice } from '../lib/composerKeys'
import { groupProvenance } from '../lib/provenanceGroups'
import AnswerMeta from './AnswerMeta'
import AnswerText from './AnswerText'
import Composer from './Composer'
import type { ComposerApi } from './Composer'
import ErrorBanner from './ErrorBanner'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'
import TurnView, { voiceMeta } from './TurnView'
import VoiceSelector from './VoiceSelector'

const INVITE_PROMPT = 'Please weigh in on the conversation so far from your perspective.'

const SAVE_SCROLL_DELAY_MS = 200
// Saved for a room scrolled to the bottom; restoreScrollTop clamps it to the bottom.
const BOTTOM = Number.MAX_SAFE_INTEGER

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('could not read the file'))
    reader.readAsDataURL(file)
  })
}

function metricsOf(el: HTMLElement): ScrollMetrics {
  return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
}

function detectTouch(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return isTouchDevice({
      coarsePointer: window.matchMedia('(pointer: coarse)').matches,
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
      hover: window.matchMedia('(hover: hover)').matches,
    })
  } catch {
    return false
  }
}

function phaseText(c: PendingCard, label: string): string {
  switch (c.phase) {
    case 'sending':
      return 'Sending…'
    case 'started':
      return `${label} is thinking…`
    case 'context':
      return `Reading context · ${c.contextCount} ${c.contextCount === 1 ? 'label' : 'labels'}`
    case 'tool':
      return `Looking up · ${c.tools[c.tools.length - 1] ?? ''}`
    case 'answer':
      return 'Answering…'
  }
}

// The finished turns of a room; memoised so keystrokes and stream events skip it while the turns reference is unchanged.
const ConversationList = memo(function ConversationList({ turns }: { turns: Turn[] }) {
  return (
    <>
      {turns.map((t) => (
        <TurnView key={t.id} turn={t} />
      ))}
    </>
  )
})

// The pending answer card: in-progress state while streaming, then errors and problems until dismissed; warnings go to the meta row.
const PendingAnswerCard = memo(function PendingAnswerCard({ card, onDismiss }: { card: PendingCard; onDismiss: () => void }) {
  const meta = voiceMeta(card.answer?.voice || card.voice)
  const Icon = meta.Icon
  const active = !card.finished
  const failed = !!card.error || card.problems.length > 0
  const leftBorder = active ? meta.border : failed ? 'border-l-danger' : meta.border
  const ring = active ? 'ring-2 ring-accent/30' : failed ? 'ring-1 ring-danger/30' : ''
  const answerContent = card.answer?.content ?? ''
  const groups = useMemo(() => groupProvenance(answerContent), [answerContent])

  let status: string
  if (active) status = phaseText(card, meta.label)
  else if (card.stopped) status = 'Stopped'
  else if (failed) status = 'Failed'
  else status = 'Done'

  return (
    <article
      aria-live="polite"
      aria-busy={active}
      className={`w-full min-w-0 rounded-card border border-l-4 border-border ${leftBorder} ${ring} bg-surface px-4 py-3`}
    >
      <header className="mb-2 flex min-w-0 items-center gap-2">
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control ${meta.soft} ${meta.text}`}>
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="text-sm font-semibold text-fg">{meta.label}</span>
        {card.answer?.model && <span className="min-w-0 truncate text-xs text-fg-subtle">{card.answer.model}</span>}
        <span
          className={`ml-auto inline-flex min-w-0 items-center gap-1.5 text-xs ${
            active ? 'text-accent' : failed && !card.stopped ? 'text-danger' : 'text-fg-subtle'
          }`}
        >
          {active && <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />}
          <span className="truncate">{status}</span>
        </span>
        {!active && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </header>

      {active && (card.contextCount > 0 || card.memoryTokens > 0) && (
        <p className="mb-2 text-xs text-fg-subtle">
          {card.memoryTokens > 0 && <span>{card.memoryTokens} memory tokens · </span>}
          <span>{card.contextCount} context items</span>
        </p>
      )}

      {active && card.tools.length > 0 && (
        <ul className="mb-2 flex flex-col gap-0.5 text-xs text-fg-subtle">
          {card.tools.map((t, i) => (
            <li key={i} className="truncate font-mono">
              {t}
            </li>
          ))}
        </ul>
      )}

      {card.answer ? (
        <div className="min-w-0 text-fg">
          <AnswerText text={card.answer.content} />
        </div>
      ) : (
        active && (
          <div className="flex animate-pulse flex-col gap-2" aria-hidden="true">
            <div className="h-3 w-11/12 rounded bg-surface-muted" />
            <div className="h-3 w-4/5 rounded bg-surface-muted" />
            <div className="h-3 w-2/3 rounded bg-surface-muted" />
          </div>
        )
      )}

      {card.stopped && <p className="mt-2 text-xs text-fg-subtle">Stopped. The answer may still appear once the server finishes.</p>}

      {card.error && (
        <div className="mt-2 flex items-start gap-2 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-sm text-danger">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{card.error}</span>
        </div>
      )}

      {card.problems.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {card.problems.map((p, i) => (
            <li key={i} className="[overflow-wrap:anywhere]">
              Unreadable server frame: {p}
            </li>
          ))}
        </ul>
      )}

      <AnswerMeta groups={groups} warnings={card.warnings} />
    </article>
  )
})

/** Props of the chat panel: the selected room and the per-room chat state held in App. */
export type ChatPanelProps = { roomId: string; chats: RoomChats }

/** The conversation of one room: the only vertical scroller with follow-or-hold auto-scroll and a jump pill, plus the bottom composer with the compact voice row. */
export default function ChatPanel({ roomId, chats }: ChatPanelProps) {
  const turnsState = chats.turnsOf(roomId)
  const voicesState = chats.voicesOf(roomId)
  const committedDraft = chats.draftOf(roomId)
  const card = chats.cardOf(roomId)
  const streaming = chats.streaming(roomId)
  const voice = chats.voiceFor(roomId)
  const savedTop = chats.scrollOf(roomId)
  const errorMessage = chats.errorOf(roomId)
  const { saveScroll, send, setVoice, dismissCard, dismissError, stop, setDraft, loadTurns, loadVoices } = chats
  const turns = turnsState.turns

  const [images, setImages] = useState<ComposerImage[]>([])
  const [imageNote, setImageNote] = useState<string | null>(null)
  const [showJump, setShowJump] = useState(false)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const imagesRef = useRef<ComposerImage[]>([])
  const imageSeq = useRef(0)
  const autoRef = useRef<AutoScrollState>(INITIAL_AUTO_SCROLL)
  const lastTopRef = useRef<{ roomId: string; top: number } | null>(null)
  const restorePending = useRef(true)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const roomIdRef = useRef(roomId)
  const composerApiRef = useRef<ComposerApi | null>(null)

  const isTouch = useMemo(detectTouch, [])

  useEffect(() => {
    imagesRef.current = images
  }, [images])

  // Runs one event through the tested follow-or-hold reducer and mirrors the pill state.
  const applyAuto = useCallback((event: AutoScrollEvent): AutoScrollState => {
    const next = reduceAutoScroll(autoRef.current, event)
    autoRef.current = next
    setShowJump(next.showJump)
    return next
  }, [])

  useLayoutEffect(() => {
    roomIdRef.current = roomId
    restorePending.current = true
    setImages((prev) => (prev.length > 0 ? [] : prev))
    setImageNote(null)
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      const last = lastTopRef.current
      if (last && last.roomId === roomId) saveScroll(roomId, last.top)
    }
  }, [roomId, saveScroll])

  const ready = turnsState.loaded || turns.length > 0 || card !== null

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (restorePending.current) {
      if (!ready) return
      restorePending.current = false
      el.scrollTop = restoreScrollTop(savedTop, metricsOf(el))
      const atBottom = isAtBottom(metricsOf(el), NEAR_BOTTOM_PX)
      applyAuto({ type: 'restore', atBottom })
      lastTopRef.current = { roomId, top: atBottom ? BOTTOM : el.scrollTop }
      return
    }
    const next = applyAuto({ type: 'content' })
    if (shouldFollow(next)) el.scrollTop = el.scrollHeight
    // savedTop is read only when a restore is pending after a room switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, turns, card, ready])

  function onScroll() {
    const el = scrollRef.current
    if (!el) return
    const next = applyAuto({ type: 'scroll', metrics: metricsOf(el) })
    const top = next.atBottom ? BOTTOM : el.scrollTop
    lastTopRef.current = { roomId, top }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const rid = roomId
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      saveScroll(rid, top)
    }, SAVE_SCROLL_DELAY_MS)
  }

  function jumpToLatest() {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    applyAuto({ type: 'jump' })
  }

  const addFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return
    const candidates: ComposerImage[] = files.map((f) => ({
      id: ++imageSeq.current,
      name: f.name || 'image',
      mimeType: f.type,
      size: f.size,
      base64: '',
      previewUrl: '',
    }))
    const picked = addImages(imagesRef.current, candidates)
    const refusals = [...picked.rejected]
    const acceptedIds = new Set(picked.images.map((i) => i.id))
    const read: ComposerImage[] = []
    for (let i = 0; i < files.length; i++) {
      const candidate = candidates[i]
      if (!acceptedIds.has(candidate.id)) continue
      try {
        const url = await readAsDataUrl(files[i])
        const base64 = base64FromDataUrl(url)
        if (!base64) {
          refusals.push(`${candidate.name}: could not be read`)
          continue
        }
        read.push({ ...candidate, base64, previewUrl: url })
      } catch (err) {
        refusals.push(`${candidate.name}: ${messageOf(err)}`)
      }
    }
    if (read.length > 0) setImages((prev) => addImages(prev, read).images)
    setImageNote(refusals.length > 0 ? `Not attached: ${refusals.join('; ')}` : null)
  }, [])

  const onFilesPicked = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files ? Array.from(e.target.files) : []
      e.target.value = ''
      void addFiles(files)
    },
    [addFiles],
  )

  const onPaste = useCallback(
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
      if (files.length === 0) return
      e.preventDefault()
      void addFiles(files)
    },
    [addFiles],
  )

  function removeImage(id: number) {
    setImages((prev) => prev.filter((i) => i.id !== id))
  }

  const doSend = useCallback(
    (prompt: string, voiceId: string) => {
      if (!prompt.trim() || streaming) return
      const sent = imagesRef.current
      const sendingRoom = roomId
      applyAuto({ type: 'jump' })
      void send(sendingRoom, prompt, voiceId, sent, () => {
        if (roomIdRef.current !== sendingRoom || sent.length === 0) return
        setImages((prev) => imagesAfterStreamStart(prev, sent))
        setImageNote(null)
      })
    },
    [streaming, roomId, applyAuto, send],
  )

  const onComposerSend = useCallback((text: string) => doSend(text, voice), [doSend, voice])

  const invite = useCallback(
    (v: string) => {
      setVoice(roomId, v)
      const text = composerApiRef.current?.commitNow() ?? ''
      doSend(text.trim() ? text : INVITE_PROMPT, v)
    },
    [setVoice, roomId, doSend],
  )

  const onSelectVoice = useCallback((v: string) => setVoice(roomId, v), [setVoice, roomId])
  const onDismissError = useCallback(() => dismissError(roomId), [dismissError, roomId])
  const onDismissCard = useCallback(() => dismissCard(roomId), [dismissCard, roomId])
  const onStop = useCallback(() => stop(roomId), [stop, roomId])

  const pendingPrompt = card && !card.finished ? card.prompt : null
  const pendingCreated = card ? card.created : ''
  const pendingUserTurn: Turn | null = useMemo(
    () =>
      pendingPrompt === null
        ? null
        : { id: -1, roomId, role: 'user', voice: '', model: '', content: pendingPrompt, created: pendingCreated },
    [pendingPrompt, pendingCreated, roomId],
  )

  const selectedLabel = voiceMeta(voice).label
  const attachFull = images.length >= MAX_IMAGES_PER_TURN
  const reloadTurns = () => void loadTurns(roomId, 'initial')

  let listState = null
  if (turns.length === 0 && !card) {
    if (turnsState.loading || !turnsState.loaded) {
      listState = turnsState.error ? (
        <ErrorState message={turnsState.error} onRetry={reloadTurns} />
      ) : (
        <LoadingSkeleton rows={4} />
      )
    } else if (turnsState.error) listState = <ErrorState message={turnsState.error} onRetry={reloadTurns} />
    else listState = <EmptyState icon={MessagesSquare} title="No turns yet" hint="Pick a voice and ask below." />
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <ErrorBanner message={errorMessage} onDismiss={onDismissError} />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]"
        >
          <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 px-3 py-4 md:px-6">
            {listState}
            {turnsState.error && turns.length > 0 && <ErrorState message={turnsState.error} onRetry={reloadTurns} />}
            <ConversationList turns={turns} />
            {pendingUserTurn && <TurnView turn={pendingUserTurn} />}
            {card && <PendingAnswerCard card={card} onDismiss={onDismissCard} />}
          </div>
        </div>
        {showJump && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 z-10 inline-flex min-h-10 -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-medium text-fg shadow-lg hover:bg-surface-muted"
          >
            <ArrowDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Jump to latest
          </button>
        )}
      </div>

      <div className="shrink-0 border-t border-border bg-surface px-3 pt-2 pb-3 md:px-6 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-2">
          {voicesState.warning && (
            <div role="status" className="flex items-center gap-2 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate" title={voicesState.warning}>
                Voice state unavailable - nudges hidden
              </span>
              <button
                type="button"
                onClick={() => void loadVoices(roomId)}
                className="min-h-8 shrink-0 rounded-control px-1 font-medium underline underline-offset-2 hover:opacity-80"
              >
                Retry
              </button>
            </div>
          )}
          {images.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Attached images">
              {images.map((img) => (
                <li key={img.id} className="relative h-16 w-16 overflow-hidden rounded-control border border-border bg-surface-muted">
                  <img src={img.previewUrl} alt={img.name} title={img.name} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(img.id)}
                    disabled={streaming}
                    aria-label={`Remove ${img.name}`}
                    className="absolute top-0.5 right-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface/90 text-fg-muted hover:text-fg disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {imageNote && (
            <div role="status" className="flex items-start gap-2 text-xs text-warning">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{imageNote}</span>
              <button
                type="button"
                onClick={() => setImageNote(null)}
                aria-label="Dismiss"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control hover:bg-warning/10"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}
          <VoiceSelector
            voices={voicesState.voices}
            selected={voice}
            onSelect={onSelectVoice}
            onInvite={invite}
            disabled={streaming}
          />
          <Composer
            key={roomId}
            roomId={roomId}
            committedDraft={committedDraft}
            setDraft={setDraft}
            onSend={onComposerSend}
            onStop={onStop}
            streaming={streaming}
            isTouch={isTouch}
            selectedLabel={selectedLabel}
            attachFull={attachFull}
            onFilesPicked={onFilesPicked}
            onPaste={onPaste}
            apiRef={composerApiRef}
          />
        </div>
      </div>
    </div>
  )
}
