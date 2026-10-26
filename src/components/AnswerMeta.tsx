import { memo, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, TriangleAlert } from 'lucide-react'
import type { ProvenanceLabel } from '../lib/provenance'
import { provenanceCountsText } from '../lib/provenanceGroups'
import type { ProvenanceGroups } from '../lib/provenanceGroups'
import ProvenanceBadge, { provenanceRefFromSegment } from './ProvenanceBadge'
import type { ProvenanceRef } from './ProvenanceBadge'

/** Props of the answer meta row: grouped provenance, a pre-formatted totals text and warnings. */
export type AnswerMetaProps = {
  groups?: ProvenanceGroups
  totals?: string
  warnings?: string[]
}

type LabelRef = { label: ProvenanceLabel; ref: ProvenanceRef }

function toRefs(labels: ProvenanceLabel[] | undefined): LabelRef[] {
  const out: LabelRef[] = []
  for (const label of labels ?? []) {
    const ref = provenanceRefFromSegment({ type: 'badge', label })
    if (ref) out.push({ label, ref })
  }
  return out
}

const TOGGLE =
  'inline-flex min-h-10 items-center gap-1 rounded-control px-2 hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-accent'

function Section({ title, items }: { title: string; items: LabelRef[] }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{title}</span>
      <div className="flex flex-wrap gap-1">
        {items.map(({ label, ref }) => (
          <ProvenanceBadge key={label.raw} refValue={ref} />
        ))}
      </div>
    </div>
  )
}

/** One compact meta row below an answer: totals, provenance counts expandable to grouped badges, and an expandable warnings note. */
export const AnswerMeta = memo(function AnswerMeta({ groups, totals, warnings }: AnswerMetaProps) {
  const [refsOpen, setRefsOpen] = useState(false)
  const [warningsOpen, setWarningsOpen] = useState(false)

  const messages = groups?.messages
  const documents = groups?.documents
  const msgRefs = useMemo(() => toRefs(messages), [messages])
  const docRefs = useMemo(() => toRefs(documents), [documents])
  const counts = useMemo(() => provenanceCountsText(msgRefs.length, docRefs.length), [msgRefs, docRefs])
  const totalsText = (totals ?? '').trim()
  const warningList = (warnings ?? []).filter((w) => w.trim() !== '')

  if (!counts && !totalsText && warningList.length === 0) return null

  const RefsChevron = refsOpen ? ChevronDown : ChevronRight
  const n = warningList.length

  return (
    <div className="mt-2 flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        {totalsText && <span className="text-fg-subtle tabular-nums">{totalsText}</span>}
        {counts && (
          <button type="button" onClick={() => setRefsOpen((o) => !o)} aria-expanded={refsOpen} className={TOGGLE}>
            <RefsChevron className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {counts}
          </button>
        )}
        {n > 0 && (
          <button
            type="button"
            onClick={() => setWarningsOpen((o) => !o)}
            aria-expanded={warningsOpen}
            className={`${TOGGLE} text-warning`}
          >
            <TriangleAlert className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {n} {n === 1 ? 'warning' : 'warnings'}
          </button>
        )}
      </div>
      {refsOpen && counts && (
        <div className="flex flex-col gap-2">
          <Section title="Messages" items={msgRefs} />
          <Section title="Documents" items={docRefs} />
        </div>
      )}
      {warningsOpen && n > 0 && (
        <div className="flex flex-col gap-1 rounded-control border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
          {warningList.map((w, i) => (
            <div key={i} className="[overflow-wrap:anywhere]">
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  )
})

export default AnswerMeta
