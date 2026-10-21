import { useEffect, useState } from 'react'
import { ApiError, getTurn, searchRoom } from '../api/client'
import type { SearchHit, Turn } from '../api/types'
import AnswerText from './AnswerText'
import type { ProvenanceRef } from './ProvenanceBadge'

type ViewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'turn'; turn: Turn }
  | { status: 'hits'; hits: SearchHit[] }

const FALLBACK_HINT =
  'A direct fetch route for journal/artefact references is not available yet - showing search results.'

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'unauthorized – open settings and enter the token'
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

/** Overlay that fetches and shows the turn behind a provenance badge, or search hits for journal and artefact labels. */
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
  }, [refValue, roomId])

  const isFallback = refValue.kind === 'journal' || refValue.kind === 'artefact'

  return (
    <div
      className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/50 lg:items-center lg:p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col bg-white shadow-xl lg:h-auto lg:max-h-[85vh] lg:max-w-2xl lg:rounded-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-neutral-200 px-4 py-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-mono text-sm font-semibold">[{refValue.label}]</h2>
            <p className="truncate text-xs text-neutral-500">{headerOf(refValue)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300"
          >
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {isFallback && <p className="mb-2 rounded bg-neutral-100 px-2 py-1 text-xs text-neutral-600">{FALLBACK_HINT}</p>}
          {state.status === 'loading' && <p className="text-sm text-neutral-500">loading…</p>}
          {state.status === 'error' && (
            <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{state.message}</div>
          )}
          {state.status === 'turn' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-600">
                <span>t{state.turn.id}</span>
                <span>{state.turn.role}</span>
                {state.turn.voice && <span>voice {state.turn.voice}</span>}
                {state.turn.model && <span>model {state.turn.model}</span>}
                <span>{state.turn.created}</span>
              </div>
              <AnswerText text={state.turn.content} />
            </div>
          )}
          {state.status === 'hits' && state.hits.length === 0 && (
            <p className="text-sm text-neutral-500">No matches found.</p>
          )}
          {state.status === 'hits' && state.hits.length > 0 && (
            <ul className="flex flex-col gap-2">
              {state.hits.map((h) => (
                <li key={`${h.kind}-${h.id}`} className="rounded border border-neutral-200 px-2 py-1">
                  <div className="flex flex-wrap gap-x-2 text-xs text-neutral-500">
                    <span className="font-semibold text-neutral-700">{h.kind}</span>
                    <span>{h.roomId}</span>
                    <span>{h.day ? h.day : h.created}</span>
                  </div>
                  <div className="whitespace-pre-wrap break-words text-sm">{h.text}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

export default ReferenceViewer
