import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { ApiError, getTurn, searchRoom } from '../api/client'
import type { SearchHit, Turn } from '../api/types'
import AnswerText from './AnswerText'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'
import ProvenanceBadge from './ProvenanceBadge'
import type { ProvenanceRef } from './ProvenanceBadge'
import { voiceMeta } from './TurnView'

type ViewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'turn'; turn: Turn }
  | { status: 'hits'; hits: SearchHit[] }

const FALLBACK_HINT =
  'A direct fetch route for journal/artefact references is not available yet - showing search results.'

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Not signed in.'
    if (err.status === 404) return `Not found (${err.message})`
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

function headerOf(ref: ProvenanceRef): string {
  if (ref.kind === 'artefact') return ref.line !== undefined ? `${ref.path}:${ref.line}` : ref.path
  if (ref.kind === 'journal') return ref.day
  return `turn ${ref.turnId}`
}

function timeOf(raw: string | null): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

/** Overlay that fetches and shows the turn behind a provenance badge (or search hits for journal and artefact labels); full-screen with safe-area padding below md, a centred dialog on md and up. */
export function ReferenceViewer({
  refValue,
  roomId,
  onClose,
}: {
  refValue: ProvenanceRef
  roomId: string
  onClose: () => void
}) {
  const [state, setState] = useState<ViewState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    const load = async (): Promise<ViewState> => {
      if (refValue.kind === 'journal' || refValue.kind === 'artefact') {
        const query = refValue.kind === 'journal' ? refValue.day : refValue.path
        const res = await searchRoom(query, { room: roomId })
        return { status: 'hits', hits: res.hits ?? [] }
      }
      const res = await getTurn(refValue.turnId)
      return { status: 'turn', turn: res.turn }
    }
    load()
      .then((s) => {
        if (!cancelled) setState(s)
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: 'error', message: describeError(err) })
      })
    return () => {
      cancelled = true
    }
  }, [refValue, roomId, attempt])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const isFallback = refValue.kind === 'journal' || refValue.kind === 'artefact'

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/50 md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Reference ${refValue.label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="flex h-full w-full flex-col bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-fg shadow-xl md:h-auto md:max-h-[80vh] md:max-w-2xl md:rounded-panel md:border md:border-border md:p-0">
        <div className="flex shrink-0 items-center gap-2 border-b border-border py-1.5 pr-2 pl-4">
          <ProvenanceBadge refValue={refValue} />
          <p className="min-w-0 flex-1 font-mono text-xs break-words text-fg-muted [overflow-wrap:anywhere]">
            {headerOf(refValue)}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="scroll-y min-h-0 flex-1 px-4 py-3">
          {isFallback && (
            <p className="mb-3 rounded-control bg-surface-muted px-2.5 py-1.5 text-xs text-fg-muted">{FALLBACK_HINT}</p>
          )}
          {state.status === 'loading' && <LoadingSkeleton rows={4} />}
          {state.status === 'error' && (
            <ErrorState message={state.message} onRetry={() => setAttempt((a) => a + 1)} />
          )}
          {state.status === 'turn' && <TurnBody turn={state.turn} />}
          {state.status === 'hits' && state.hits.length === 0 && (
            <EmptyState title="No matches found" hint="Try the search in the header with other words." />
          )}
          {state.status === 'hits' && state.hits.length > 0 && (
            <ul className="flex flex-col gap-2">
              {state.hits.map((h) => (
                <li key={`${h.kind}-${h.id}`} className="rounded-card border border-border px-3 py-2">
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
                    <span className="rounded-badge bg-surface-muted px-1.5 font-medium text-fg-muted">{h.kind}</span>
                    <span className="font-mono">{h.roomId}</span>
                    <span>{h.day ? h.day : timeOf(h.created)}</span>
                  </div>
                  <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">{h.text}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

function TurnBody({ turn }: { turn: Turn }) {
  const isUser = turn.role === 'user'
  const meta = voiceMeta(turn.voice)
  const Icon = meta.Icon
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
        {!isUser && turn.voice && (
          <span className={`inline-flex items-center gap-1 font-semibold ${meta.text}`}>
            <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {meta.label}
          </span>
        )}
        {isUser && <span className="font-semibold text-fg">Frank</span>}
        {turn.model && <span>{turn.model}</span>}
        <span className="font-mono">t{turn.id}</span>
        <span>{timeOf(turn.created)}</span>
      </div>
      <AnswerText text={turn.content} />
    </div>
  )
}

export default ReferenceViewer
