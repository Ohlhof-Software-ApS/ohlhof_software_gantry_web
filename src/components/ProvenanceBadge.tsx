import { createContext, useContext } from 'react'
import { FileCode, Layers, Notebook, Quote, Tag } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { referenceFor } from '../lib/provenance'
import type { Segment } from '../lib/provenance'
import { badgeStyleFor } from '../lib/provenanceBadge'
import type { BadgeIcon } from '../lib/provenanceBadge'

/** A clickable provenance reference: a turn (verbatim or condensed), a journal day or an artefact path. */
export type ProvenanceRef =
  | { kind: 'verbatim' | 'condensed'; turnId: number; label: string }
  | { kind: 'journal'; day: string; label: string }
  | { kind: 'artefact'; path: string; line?: number; label: string }

/** Opens the reference viewer for a provenance reference; null when no provider is mounted. */
export const ReferenceContext = createContext<{ open: (ref: ProvenanceRef) => void } | null>(null)

const BADGE_ICONS: Record<BadgeIcon, LucideIcon> = {
  quote: Quote,
  layers: Layers,
  notebook: Notebook,
  'file-code': FileCode,
  tag: Tag,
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

function shortText(ref: ProvenanceRef): string {
  switch (ref.kind) {
    case 'verbatim':
    case 'condensed':
      return `t${ref.turnId}`
    case 'journal':
      return ref.day
    case 'artefact': {
      const base = ref.path.split('/').pop() || ref.path
      return ref.line !== undefined ? `${base}:${ref.line}` : base
    }
  }
}

/** Compact pill badge for one provenance label, styled per kind; a click opens the reference viewer through `ReferenceContext`. */
export default function ProvenanceBadge({ refValue }: { refValue: ProvenanceRef }) {
  const ctx = useContext(ReferenceContext)
  const style = badgeStyleFor(refValue.kind)
  const Icon = BADGE_ICONS[style.icon] ?? Tag
  const className = `mx-0.5 inline-flex max-w-full items-center gap-1 rounded-full px-1.5 py-px align-baseline font-mono text-[11px] leading-4 ${style.className}`
  const content = (
    <>
      <Icon className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="truncate">{shortText(refValue)}</span>
    </>
  )
  if (!ctx) {
    return (
      <span title={titleFor(refValue)} aria-label={refValue.label} className={className}>
        {content}
      </span>
    )
  }
  return (
    <button
      type="button"
      title={titleFor(refValue)}
      aria-label={titleFor(refValue)}
      onClick={() => ctx.open(refValue)}
      className={`${className} cursor-pointer hover:opacity-80 focus-visible:ring-2 focus-visible:ring-accent`}
    >
      {content}
    </button>
  )
}
