import { useLayoutEffect, useMemo, useRef, useState, useEffect } from 'react'
import type { ChangeEvent, ClipboardEvent, KeyboardEvent } from 'react'
import { ArrowDown, ImagePlus, LoaderCircle, MessagesSquare, Send, Square, TriangleAlert, X } from 'lucide-react'
import { MAX_IMAGES_PER_TURN } from '../api/client'
import type { Turn } from '../api/types'
import type { PendingCard, RoomChats } from '../hooks/useRoomChats'
import { INITIAL_AUTO_SCROLL, NEAR_BOTTOM_PX, isAtBottom, reduceAutoScroll, restoreScrollTop, shouldFollow } from '../lib/autoScroll'
import type { AutoScrollEvent, AutoScrollState, ScrollMetrics } from '../lib/autoScroll'
import { addImages, base64FromDataUrl, imagesAfterStreamStart } from '../lib/composerImages'
import type { ComposerImage } from '../lib/composerImages'
import { composerKeyAction, isTouchDevice } from '../lib/composerKeys'
import { groupProvenance } from '../lib/provenanceGroups'
import AnswerMeta from './AnswerMeta'
import AnswerText from './AnswerText'
import ErrorBanner from './ErrorBanner'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'
import TurnView, { voiceMeta } from './TurnView'
import VoiceSelector from './VoiceSelector'

const INVITE_PROMPT = 'Please weigh in on the conversation so far from your perspective.'

const MAX_TEXTAREA_PX = 192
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

// The pending answer card: in-progress state while streaming, then errors and problems until dismissed; warnings go to the meta row.
function PendingAnswerCard({ card, onDismiss }: { card: PendingCard; onDismiss: () => void }) {
  const meta = voiceMeta(card.answer?.voice || card.voice)
  const Icon = meta.Icon
  const active = !card.finished
  const failed = !!card.error || card.problems.length > 0
  const leftBorder = active ? meta.border : failed ? 'border-l-danger' : meta.border
  const ring = active ? 'ring-2 ring-accent/30' : failed ? 'ring-1 ring-danger/30' : ''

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

      <AnswerMeta groups={groupProvenance(card.answer?.content ?? '')} warnings={card.warnings} />
    </article>
  )
}

/** Props of the chat panel: the selected room and the per-room chat state held in App. */
export type ChatPanelProps = { roomId: string; chats: RoomChats }

/** The conversation of one room: the only vertical scroller with follow-or-hold auto-scroll and a jump pill, plus the bottom composer with the compact voice row. */
export default function ChatPanel({ roomId, chats }: ChatPanelProps) {
  const turnsState = chats.turnsOf(roomId)
  const voicesState = chats.voicesOf(roomId)
  const draft = chats.draftOf(roomId)
  const card = chats.cardOf(roomId)
  const streaming = chats.streaming(roomId)
  const voice = chats.voiceFor(roomId)
  const savedTop = chats.scrollOf(roomId)
  const { saveScroll } = chats
  const turns = turnsState.turns

  const [images, setImages] = useState<ComposerImage[]>([])
  const [imageNote, setImageNote] = useState<string | null>(null)
  const [showJump, setShowJump] = useState(false)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const imagesRef = useRef<ComposerImage[]>([])
  const imageSeq = useRef(0)
  const autoRef = useRef<AutoScrollState>(INITIAL_AUTO_SCROLL)
  const lastTopRef = useRef<{ roomId: string; top: number } | null>(null)
  const restorePending = useRef(true)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const roomIdRef = useRef(roomId)

  const isTouch = useMemo(detectTouch, [])

  useEffect(() => {
    imagesRef.current = images
  }, [images])

  // Runs one event through the tested follow-or-hold reducer and mirrors the pill state.
  function applyAuto(event: AutoScrollEvent): AutoScrollState {
    const next = reduceAutoScroll(autoRef.current, event)
    autoRef.current = next
    setShowJump(next.showJump)
    return next
  }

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

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`
  }, [draft])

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

  async function addFiles(files: File[]) {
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
  }

  function onFilesPicked(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : []
    e.target.value = ''
    void addFiles(files)
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
    if (files.length === 0) return
    e.preventDefault()
    void addFiles(files)
  }

  function removeImage(id: number) {
    setImages((prev) => prev.filter((i) => i.id !== id))
  }

  function doSend(prompt: string, voiceId: string) {
    if (!prompt.trim() || streaming) return
    const sent = images
    const sendingRoom = roomId
    applyAuto({ type: 'jump' })
    void chats.send(roomId, prompt, voiceId, sent, () => {
      if (roomIdRef.current !== sendingRoom || sent.length === 0) return
      setImages((prev) => imagesAfterStreamStart(prev, sent))
      setImageNote(null)
    })
  }

  function invite(v: string) {
    chats.setVoice(roomId, v)
    doSend(draft.trim() ? draft : INVITE_PROMPT, v)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const action = composerKeyAction(
      {
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        isComposing: e.nativeEvent.isComposing,
      },
      isTouch,
    )
    if (action === 'send') {
      e.preventDefault()
      doSend(draft, voice)
    }
  }

  const pendingUserTurn: Turn | null =
    card && !card.finished
      ? { id: -1, roomId, role: 'user', voice: '', model: '', content: card.prompt, created: card.created }
      : null

  const selectedLabel = voiceMeta(voice).label
  const attachFull = images.length >= MAX_IMAGES_PER_TURN
  const reloadTurns = () => void chats.loadTurns(roomId, 'initial')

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
      <ErrorBanner message={chats.errorOf(roomId)} onDismiss={() => chats.dismissError(roomId)} />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]"
        >
          <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 px-3 py-4 md:px-6">
            {listState}
            {turnsState.error && turns.length > 0 && <ErrorState message={turnsState.error} onRetry={reloadTurns} />}
            {turns.map((t) => (
              <TurnView key={t.id} turn={t} />
            ))}
            {pendingUserTurn && <TurnView turn={pendingUserTurn} />}
            {card && <PendingAnswerCard card={card} onDismiss={() => chats.dismissCard(roomId)} />}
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
                onClick={() => void chats.loadVoices(roomId)}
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
            onSelect={(v) => chats.setVoice(roomId, v)}
            onInvite={invite}
            disabled={streaming}
          />
          <div className="flex min-w-0 items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              hidden
              onChange={onFilesPicked}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={streaming || attachFull}
              aria-label="Attach images"
              title={attachFull ? `At most ${MAX_IMAGES_PER_TURN} images per turn` : 'Attach images (PNG, JPEG, WebP, max 5 MB)'}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-border bg-surface text-fg-muted hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => chats.setDraft(roomId, e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              rows={1}
              enterKeyHint="enter"
              aria-label={`Message to ${selectedLabel}`}
              placeholder={isTouch ? `Ask ${selectedLabel}…` : `Ask ${selectedLabel}… (⌘/Ctrl+Enter to send)`}
              className="min-h-10 min-w-0 flex-1 resize-none rounded-control border border-border bg-bg px-3 py-2 text-base text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => chats.stop(roomId)}
                aria-label="Stop"
                className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted"
              >
                <Square className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => doSend(draft, voice)}
                disabled={!draft.trim()}
                aria-label="Send"
                title={isTouch ? 'Send' : 'Send (⌘/Ctrl+Enter)'}
                className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-control bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
