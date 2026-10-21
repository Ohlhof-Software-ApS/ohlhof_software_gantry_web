import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ApiError, getVoices, listTurns, postTurn } from '../api/client'
import type { Turn, TurnEvent, VoiceState } from '../api/types'
import TurnView from './TurnView'
import VoiceSelector from './VoiceSelector'

const INVITE_PROMPT = 'Please weigh in on the conversation so far from your perspective.'

type PhaseName = 'sending' | 'started' | 'context' | 'tool' | 'answer' | 'error' | 'done'

type Phase = {
  name: PhaseName
  voice: string
  contextCount: number
  labels: string[]
  memoryTokens: number
  tools: string[]
  warnings: string[]
  answer: { voice: string; model: string; content: string } | null
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'unauthorized – open settings and enter the token'
    if (err.status === 503) return `room store unavailable (${err.message})`
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

function phaseText(p: Phase): string {
  switch (p.name) {
    case 'sending':
      return 'sending…'
    case 'started':
      return `${p.voice} is thinking…`
    case 'context':
      return `${p.voice} read ${p.contextCount} memory items`
    case 'tool':
      return `${p.voice} is looking things up…`
    case 'answer':
      return `${p.voice} answered`
    case 'error':
      return 'failed'
    case 'done':
      return 'done'
  }
}

function applyEvent(p: Phase, e: TurnEvent): Phase {
  switch (e.type) {
    case 'started':
      return { ...p, name: 'started', voice: e.data.voice || p.voice }
    case 'context': {
      const labels = Array.isArray(e.data.labels) ? e.data.labels : []
      const count = typeof e.data.items === 'number' ? e.data.items : labels.length
      return { ...p, name: 'context', contextCount: count, labels, memoryTokens: e.data.memoryTokens ?? 0 }
    }
    case 'tool':
      return { ...p, name: 'tool', tools: [...p.tools, `${e.data.round}: ${e.data.label}`] }
    case 'warning':
      return { ...p, warnings: [...p.warnings, e.data.message] }
    case 'answer':
      return {
        ...p,
        name: 'answer',
        answer: { voice: e.data.voice, model: e.data.model, content: e.data.content },
      }
    case 'error':
      return { ...p, name: 'error' }
    case 'done':
      return { ...p, name: 'done' }
  }
}

/** Props of the chat panel. */
export type ChatPanelProps = { roomId: string }

/** The conversation of one room: turns, voice selector with nudge invites and streamed answers. */
export default function ChatPanel({ roomId }: ChatPanelProps) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [voices, setVoices] = useState<VoiceState[]>([])
  const [voice, setVoice] = useState<string>('lead')
  const [draft, setDraft] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [phase, setPhase] = useState<Phase | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const streamingRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    Promise.all([listTurns(roomId), getVoices(roomId)])
      .then(([t, v]) => {
        if (cancelled) return
        setTurns(t.turns ?? [])
        setVoices(v.voices ?? [])
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(describeError(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [roomId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [turns, phase])

  async function refresh() {
    try {
      const [t, v] = await Promise.all([listTurns(roomId), getVoices(roomId)])
      if (!mountedRef.current) return
      setTurns(t.turns ?? [])
      setVoices(v.voices ?? [])
    } catch (err) {
      if (mountedRef.current) setError(describeError(err))
    }
  }

  async function send(prompt: string, voiceId: string) {
    const text = prompt.trim()
    if (!text || streamingRef.current) return
    streamingRef.current = true
    const temp: Turn = {
      id: -Date.now(),
      roomId,
      role: 'user',
      voice: '',
      model: '',
      content: text,
      created: new Date().toISOString(),
    }
    setTurns((prev) => [...prev, temp])
    setStreaming(true)
    setDraft('')
    setError(null)
    setPhase({
      name: 'sending',
      voice: voiceId,
      contextCount: 0,
      labels: [],
      memoryTokens: 0,
      tools: [],
      warnings: [],
      answer: null,
    })
    const controller = new AbortController()
    abortRef.current = controller
    const onEvent = (e: TurnEvent) => {
      if (!mountedRef.current) return
      if (e.type === 'error') setError(e.data.message)
      setPhase((p) => (p ? applyEvent(p, e) : p))
    }
    try {
      await postTurn(roomId, text, voiceId, onEvent, controller.signal)
    } catch (err) {
      if (!controller.signal.aborted && mountedRef.current) setError(describeError(err))
    }
    if (controller.signal.aborted || !mountedRef.current) return
    await refresh()
    if (!mountedRef.current) return
    setPhase((p) => (p ? { ...p, answer: null } : p))
    setStreaming(false)
    streamingRef.current = false
    abortRef.current = null
  }

  function invite(v: string) {
    setVoice(v)
    void send(draft.trim() ? draft : INVITE_PROMPT, v)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(draft, voice)
    }
  }

  const streamedTurn: Turn | null =
    phase && phase.answer
      ? {
          id: -1,
          roomId,
          role: 'assistant',
          voice: phase.answer.voice,
          model: phase.answer.model,
          content: phase.answer.content,
          created: new Date().toISOString(),
        }
      : null

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div className="flex flex-col gap-3">
          {loading && turns.length === 0 && <p className="text-sm text-neutral-500">loading…</p>}
          {!loading && turns.length === 0 && !streaming && (
            <p className="text-sm text-neutral-500">No turns yet – pick a voice and ask something.</p>
          )}
          {turns.map((t) => (
            <TurnView key={t.id} turn={t} />
          ))}
          {streamedTurn && <TurnView turn={streamedTurn} />}
          {phase && phase.warnings.length > 0 && (
            <div className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
              {phase.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}
          {error && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
          <div ref={endRef} />
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-neutral-200 bg-white px-3 py-2">
        {streaming && phase && (
          <div className="flex flex-col gap-1 rounded bg-neutral-100 px-2 py-1 text-xs text-neutral-700" aria-live="polite">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-blue-500" />
              <span className="font-medium">{phaseText(phase)}</span>
              {phase.memoryTokens > 0 && <span className="text-neutral-500">{phase.memoryTokens} memory tokens</span>}
            </div>
            {phase.labels.length > 0 && (
              <div className="break-words text-neutral-500">{phase.labels.join(' ')}</div>
            )}
            {phase.tools.length > 0 && (
              <ul className="text-neutral-600">
                {phase.tools.map((t, i) => (
                  <li key={i} className="break-words">
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <VoiceSelector voices={voices} selected={voice} onSelect={setVoice} onInvite={invite} disabled={streaming} />
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            placeholder="Message (Enter sends, Shift+Enter new line)"
            className="min-w-0 flex-1 resize-y rounded border border-neutral-300 px-2 py-1 text-sm"
          />
          <button
            type="button"
            onClick={() => void send(draft, voice)}
            disabled={streaming || !draft.trim()}
            className="rounded bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            Ask {voice}
          </button>
        </div>
      </div>
    </div>
  )
}
