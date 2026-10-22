import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent, KeyboardEvent } from 'react'
import { ImagePlus, LoaderCircle, MessagesSquare, Send, Square, TriangleAlert, X } from 'lucide-react'
import {
  ApiError,
  MAX_IMAGES_PER_TURN,
  checkImage,
  getVoices,
  isUnauthorized,
  listTurns,
  onRequestSucceeded,
  postTurn,
} from '../api/client'
import type { Turn, TurnEvent, TurnImageInput, VoiceState } from '../api/types'
import { reduceBanner } from '../lib/errorBanner'
import type { BannerEvent, BannerState } from '../lib/errorBanner'
import AnswerText from './AnswerText'
import ErrorBanner from './ErrorBanner'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'
import TurnView, { voiceMeta } from './TurnView'
import VoiceSelector from './VoiceSelector'

const INVITE_PROMPT = 'Please weigh in on the conversation so far from your perspective.'

const NEAR_BOTTOM_PX = 120
const MAX_TEXTAREA_PX = 192

type PhaseName = 'sending' | 'started' | 'context' | 'tool' | 'answer'

type PendingCard = {
  voice: string
  prompt: string
  created: string
  phase: PhaseName
  contextCount: number
  contextLabels: string[]
  memoryTokens: number
  tools: string[]
  warnings: string[]
  answer?: { voice: string; model: string; content: string }
  error?: string
  problems: string[]
  finished: boolean
  stopped: boolean
}

type PendingImage = { id: number; mimeType: string; base64: string; name: string; previewUrl: string }

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503) return `Room store unavailable (${err.message})`
    return err.message
  }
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

function applyEvent(c: PendingCard, e: TurnEvent): PendingCard {
  switch (e.type) {
    case 'started':
      return { ...c, phase: 'started', voice: e.data.voice || c.voice }
    case 'context': {
      const labels = Array.isArray(e.data.labels) ? e.data.labels : []
      const count = typeof e.data.items === 'number' ? e.data.items : labels.length
      return { ...c, phase: 'context', contextCount: count, contextLabels: labels, memoryTokens: e.data.memoryTokens ?? 0 }
    }
    case 'tool':
      return { ...c, phase: 'tool', tools: [...c.tools, e.data.label || e.data.tool] }
    case 'warning':
      return { ...c, warnings: [...c.warnings, e.data.message] }
    case 'answer':
      return {
        ...c,
        phase: 'answer',
        answer: { voice: e.data.voice, model: e.data.model, content: e.data.content },
      }
    case 'error':
      return { ...c, error: e.data.message || 'The voice call failed.' }
    case 'done':
      return { ...c, finished: true }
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

function needsKeeping(c: PendingCard): boolean {
  return c.stopped || !!c.error || c.problems.length > 0 || c.warnings.length > 0
}

// The pending answer card: in-progress state while streaming, then errors, warnings and problems until dismissed.
function PendingAnswerCard({ card, onDismiss }: { card: PendingCard; onDismiss: () => void }) {
  const meta = voiceMeta(card.answer?.voice || card.voice)
  const Icon = meta.Icon
  const active = !card.finished
  const failed = !!card.error || card.problems.length > 0
  const warned = card.warnings.length > 0
  const leftBorder = active ? meta.border : failed ? 'border-l-danger' : warned ? 'border-l-warning' : meta.border
  const ring = active ? 'ring-2 ring-accent/30' : failed ? 'ring-1 ring-danger/30' : warned ? 'ring-1 ring-warning/30' : ''

  let status: string
  if (active) status = phaseText(card, meta.label)
  else if (card.stopped) status = 'Stopped'
  else if (failed) status = 'Failed'
  else if (warned) status = 'Finished with warnings'
  else status = 'Done'

  return (
    <article
      aria-live="polite"
      aria-busy={active}
      className={`w-full rounded-card border border-l-4 border-border ${leftBorder} ${ring} bg-surface px-4 py-3`}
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
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </header>

      {(card.contextLabels.length > 0 || card.memoryTokens > 0) && (
        <p className="mb-2 text-xs break-words text-fg-subtle">
          {card.memoryTokens > 0 && <span>{card.memoryTokens} memory tokens · </span>}
          <span className="font-mono">{card.contextLabels.join(' ')}</span>
        </p>
      )}

      {card.tools.length > 0 && (
        <ul className="mb-2 flex flex-col gap-0.5 text-xs text-fg-subtle">
          {card.tools.map((t, i) => (
            <li key={i} className="truncate font-mono">
              {t}
            </li>
          ))}
        </ul>
      )}

      {card.answer ? (
        <div className="text-fg">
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

      {card.warnings.length > 0 && (
        <div className="mt-2 flex flex-col gap-1 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {card.warnings.map((w, i) => (
            <div key={i} className="break-words">
              {w}
            </div>
          ))}
        </div>
      )}

      {card.error && (
        <div className="mt-2 flex items-start gap-2 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-sm text-danger">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 break-words">{card.error}</span>
        </div>
      )}

      {card.problems.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {card.problems.map((p, i) => (
            <li key={i} className="break-words">
              Unreadable server frame: {p}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

/** Props of the chat panel. */
export type ChatPanelProps = { roomId: string }

/** The conversation of one room: voice cards, a streamed pending answer card and the sticky composer with the voice selector and image attach. */
export default function ChatPanel({ roomId }: ChatPanelProps) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [turnsLoading, setTurnsLoading] = useState(false)
  const [turnsError, setTurnsError] = useState<string | null>(null)
  const [voices, setVoices] = useState<VoiceState[]>([])
  const [voicesWarning, setVoicesWarning] = useState<string | null>(null)
  const [voice, setVoice] = useState<string>('lead')
  const [draft, setDraft] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [card, setCard] = useState<PendingCard | null>(null)
  const [banner, setBanner] = useState<BannerState>(null)
  const [images, setImages] = useState<PendingImage[]>([])
  const [imageNote, setImageNote] = useState<string | null>(null)

  const streamingRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const turnsSeq = useRef(0)
  const voicesSeq = useRef(0)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const nearBottomRef = useRef(true)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const imagesRef = useRef<PendingImage[]>([])
  const imageSeq = useRef(0)

  useEffect(() => {
    imagesRef.current = images
  }, [images])

  const dispatchBanner = useCallback((event: BannerEvent) => {
    setBanner((s) => reduceBanner(s, event))
  }, [])

  useEffect(() => onRequestSucceeded(() => dispatchBanner({ type: 'success' })), [dispatchBanner])

  const loadTurns = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const seq = ++turnsSeq.current
      if (mode === 'initial') {
        setTurnsLoading(true)
        setTurnsError(null)
      }
      try {
        const res = await listTurns(roomId)
        if (seq !== turnsSeq.current) return
        setTurns(res.turns ?? [])
        setTurnsError(null)
        dispatchBanner({ type: 'success' })
      } catch (err) {
        if (seq !== turnsSeq.current || isUnauthorized(err)) return
        if (mode === 'initial') setTurnsError(describeError(err))
        else dispatchBanner({ type: 'error', message: `Turns could not be refreshed: ${describeError(err)}` })
      } finally {
        if (seq === turnsSeq.current) setTurnsLoading(false)
      }
    },
    [roomId, dispatchBanner],
  )

  const loadVoices = useCallback(async () => {
    const seq = ++voicesSeq.current
    try {
      const res = await getVoices(roomId)
      if (seq !== voicesSeq.current) return
      setVoices(res.voices ?? [])
      setVoicesWarning(null)
      dispatchBanner({ type: 'success' })
    } catch (err) {
      if (seq !== voicesSeq.current || isUnauthorized(err)) return
      setVoices([])
      setVoicesWarning(describeError(err))
    }
  }, [roomId, dispatchBanner])

  useEffect(() => {
    abortRef.current?.abort()
    abortRef.current = null
    streamingRef.current = false
    nearBottomRef.current = true
    setStreaming(false)
    setCard(null)
    setTurns([])
    setVoices([])
    setVoicesWarning(null)
    setImages([])
    setImageNote(null)
    dispatchBanner({ type: 'roomSwitch', roomId })
    void loadTurns('initial')
    void loadVoices()
  }, [roomId, loadTurns, loadVoices, dispatchBanner])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      abortRef.current = null
    },
    [],
  )

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !nearBottomRef.current) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [turns, card])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`
  }, [draft])

  function onScroll() {
    const el = scrollRef.current
    if (!el) return
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
  }

  async function addFiles(files: File[]) {
    if (files.length === 0) return
    const refusals: string[] = []
    const accepted: File[] = []
    let slots = MAX_IMAGES_PER_TURN - imagesRef.current.length
    for (const f of files) {
      const name = f.name || 'image'
      const reason = checkImage(f.type, f.size)
      if (reason) {
        refusals.push(`${name}: ${reason}`)
        continue
      }
      if (slots <= 0) {
        refusals.push(`${name}: at most ${MAX_IMAGES_PER_TURN} images per turn`)
        continue
      }
      slots--
      accepted.push(f)
    }
    const read: PendingImage[] = []
    for (const f of accepted) {
      try {
        const url = await readAsDataUrl(f)
        const comma = url.indexOf(',')
        const base64 = comma >= 0 ? url.slice(comma + 1) : ''
        if (!base64) {
          refusals.push(`${f.name || 'image'}: could not be read`)
          continue
        }
        read.push({ id: ++imageSeq.current, mimeType: f.type, base64, name: f.name || 'image', previewUrl: url })
      } catch (err) {
        refusals.push(`${f.name || 'image'}: ${describeError(err)}`)
      }
    }
    if (read.length > 0) setImages((prev) => [...prev, ...read].slice(0, MAX_IMAGES_PER_TURN))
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

  async function send(prompt: string, voiceId: string) {
    const text = prompt.trim()
    if (!text || streamingRef.current) return
    const outgoing: TurnImageInput[] = images.map(({ mimeType, base64 }) => ({ mimeType, base64 }))
    streamingRef.current = true
    nearBottomRef.current = true
    setStreaming(true)
    setDraft('')
    setCard({
      voice: voiceId,
      prompt: text,
      created: new Date().toISOString(),
      phase: 'sending',
      contextCount: 0,
      contextLabels: [],
      memoryTokens: 0,
      tools: [],
      warnings: [],
      problems: [],
      finished: false,
      stopped: false,
    })
    const controller = new AbortController()
    abortRef.current = controller
    let started = false

    const onEvent = (e: TurnEvent) => {
      if (abortRef.current !== controller) return
      if (!started) {
        started = true
        dispatchBanner({ type: 'success' })
        if (outgoing.length > 0) {
          setImages([])
          setImageNote(null)
        }
      }
      setCard((c) => (c ? applyEvent(c, e) : c))
    }
    const onProblem = (problem: string) => {
      if (abortRef.current !== controller) return
      setCard((c) => (c ? { ...c, problems: [...c.problems, problem] } : c))
    }

    try {
      await postTurn(
        roomId,
        text,
        voiceId,
        onEvent,
        controller.signal,
        onProblem,
        outgoing.length > 0 ? outgoing : undefined,
      )
    } catch (err) {
      if (abortRef.current !== controller) return
      if (controller.signal.aborted) {
        setCard((c) => (c ? { ...c, stopped: true, finished: true } : c))
      } else if (!started) {
        setCard(null)
        setDraft((d) => (d.trim() ? d : text))
        if (!isUnauthorized(err)) dispatchBanner({ type: 'error', message: `Message not sent: ${describeError(err)}` })
      } else {
        setCard((c) => (c ? { ...c, error: c.error ?? describeError(err), finished: true } : c))
      }
    }

    if (abortRef.current !== controller) return
    abortRef.current = null
    streamingRef.current = false
    setStreaming(false)
    setCard((c) => (c ? { ...c, finished: true } : c))
    if (!started && !controller.signal.aborted) return
    await Promise.all([loadTurns('refresh'), loadVoices()])
    setCard((c) => (c && c.finished && !needsKeeping(c) ? null : c))
  }

  function stop() {
    abortRef.current?.abort()
  }

  function invite(v: string) {
    setVoice(v)
    void send(draft.trim() ? draft : INVITE_PROMPT, v)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(draft, voice)
    }
  }

  const pendingUserTurn: Turn | null =
    card && !card.finished
      ? { id: -1, roomId, role: 'user', voice: '', model: '', content: card.prompt, created: card.created }
      : null

  const selectedLabel = voiceMeta(voice).label
  const attachFull = images.length >= MAX_IMAGES_PER_TURN

  let listState = null
  if (turns.length === 0 && !card) {
    if (turnsLoading) listState = <LoadingSkeleton rows={4} />
    else if (turnsError) listState = <ErrorState message={turnsError} onRetry={() => void loadTurns('initial')} />
    else listState = <EmptyState icon={MessagesSquare} title="No turns yet" hint="Pick a voice and ask below." />
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <ErrorBanner message={banner?.message ?? null} onDismiss={() => dispatchBanner({ type: 'dismiss' })} />

      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 py-4 md:px-6">
          {listState}
          {turnsError && turns.length > 0 && (
            <ErrorState message={turnsError} onRetry={() => void loadTurns('initial')} />
          )}
          {turns.map((t) => (
            <TurnView key={t.id} turn={t} />
          ))}
          {pendingUserTurn && <TurnView turn={pendingUserTurn} />}
          {card && <PendingAnswerCard card={card} onDismiss={() => setCard(null)} />}
        </div>
      </div>

      <div className="sticky bottom-0 z-10 shrink-0 border-t border-border bg-surface px-3 pt-2 pb-3 md:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
          {voicesWarning && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-control bg-warning/10 px-2.5 py-1.5 text-xs text-warning"
            >
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate" title={voicesWarning}>
                Voice state unavailable - nudges hidden
              </span>
              <button
                type="button"
                onClick={() => void loadVoices()}
                className="shrink-0 rounded-control px-1 font-medium underline underline-offset-2 hover:opacity-80"
              >
                Retry
              </button>
            </div>
          )}
          <VoiceSelector voices={voices} selected={voice} onSelect={setVoice} onInvite={invite} disabled={streaming} />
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
                    className="absolute top-0.5 right-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface/90 text-fg-muted hover:text-fg disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-2">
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
              className="inline-flex min-h-10 w-10 shrink-0 items-center justify-center rounded-control border border-border bg-surface text-fg-muted hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              rows={1}
              aria-label={`Message to ${selectedLabel}`}
              placeholder={`Ask ${selectedLabel}… (⌘/Ctrl+Enter to send)`}
              className="min-h-10 min-w-0 flex-1 resize-none rounded-control border border-border bg-bg px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
            />
            {streaming ? (
              <button
                type="button"
                onClick={stop}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-control border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted"
              >
                <Square className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void send(draft, voice)}
                disabled={!draft.trim()}
                title="Send (⌘/Ctrl+Enter)"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-control bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Send
              </button>
            )}
          </div>
          {imageNote && (
            <div role="status" className="flex items-start gap-2 text-xs text-warning">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">{imageNote}</span>
              <button
                type="button"
                onClick={() => setImageNote(null)}
                aria-label="Dismiss"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-control hover:bg-warning/10"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
