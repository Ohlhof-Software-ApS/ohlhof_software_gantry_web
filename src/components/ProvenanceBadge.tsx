import { createContext, useContext } from 'react'
import { referenceFor } from '../lib/provenance'
import type { Segment } from '../lib/provenance'

/** A clickable provenance reference: a turn (verbatim or condensed), a journal day or an artefact path. */
export type ProvenanceRef =
  | { kind: 'verbatim' | 'condensed'; turnId: number; label: string }
  | { kind: 'journal'; day: string; label: string }
  | { kind: 'artefact'; path: string; line?: number; label: string }

/** Opens the reference viewer for a provenance reference; null when no provider is mounted. */
export const ReferenceContext = createContext<{ open: (ref: ProvenanceRef) => void } | null>(null)

const KIND_STYLES: Record<ProvenanceRef['kind'], string> = {
  verbatim: 'bg-sky-100 text-sky-800 border-sky-300 hover:bg-sky-200',
  condensed: 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200',
  journal: 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200',
  artefact: 'bg-violet-100 text-violet-800 border-violet-300 hover:bg-violet-200',
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const TURN_RE = /^t(\d+)$/
const ARTEFACT_LINE_RE = /^(.+?):(\d+)(?:-\d+)?$/

/** Maps a lib/provenance badge segment to a `ProvenanceRef`; null for text segments or missing data. */
export function provenanceRefFromSegment(seg: Segment): ProvenanceRef | null {
  if (seg.type !== 'badge') return null
  const raw = String(seg.label.raw ?? '').trim()
  const inner = raw.replace(/^\[/, '').replace(/\]$/, '').trim()
  const space = inner.indexOf(' ')
  if (space <= 0) return null
  const kind = inner.slice(0, space)
  const rest = inner.slice(space + 1).trim()
  const label = inner
  if (kind === 'verbatim' || kind === 'condensed') {
    let turnId: number | null = null
    const target = referenceFor(seg.label)
    if (target.type === 'turn' && Number.isFinite(target.turnId) && target.turnId > 0) turnId = target.turnId
    if (turnId === null) {
      const m = TURN_RE.exec(rest)
      if (m) turnId = Number(m[1])
    }
    if (turnId === null || !Number.isFinite(turnId) || turnId <= 0) return null
    return { kind, turnId, label }
  }
  if (kind === 'journal') {
    if (!DAY_RE.test(rest)) return null
    return { kind: 'journal', day: rest, label }
  }
  if (kind === 'artefact') {
    if (!rest) return null
    const m = ARTEFACT_LINE_RE.exec(rest)
    if (m) return { kind: 'artefact', path: m[1], line: Number(m[2]), label }
    return { kind: 'artefact', path: rest, label }
  }
  return null
}

function titleFor(ref: ProvenanceRef): string {
  switch (ref.kind) {
    case 'verbatim':
      return `Open verbatim turn ${ref.turnId}`
    case 'condensed':
      return `Condensed summary of turn ${ref.turnId} - open the original turn`
    case 'journal':
      return `Journal of ${ref.day} - search the room memory`
    case 'artefact':
      return `Artefact ${ref.path}${ref.line !== undefined ? `:${ref.line}` : ''} - search the room memory`
  }
}

/** Inline pill badge for one provenance label; a click opens the reference viewer through `ReferenceContext`. */
export default function ProvenanceBadge({ refValue }: { refValue: ProvenanceRef }) {
  const ctx = useContext(ReferenceContext)
  return (
    <button
      type="button"
      title={titleFor(refValue)}
      disabled={!ctx}
      onClick={() => ctx?.open(refValue)}
      className={`mx-0.5 inline-flex items-center rounded-full border px-1.5 py-0 align-baseline font-mono text-[11px] leading-5 disabled:cursor-default disabled:opacity-70 ${KIND_STYLES[refValue.kind]}`}
    >
      {refValue.label}
    </button>
  )
}
