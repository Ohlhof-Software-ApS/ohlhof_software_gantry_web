import { memo, useMemo, useState } from 'react'
import { Bot, ChevronDown, ChevronRight, Compass, Megaphone, Palette, ShieldAlert, User, Wrench } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Turn } from '../api/types'
import { groupProvenance } from '../lib/provenanceGroups'
import { formatCalls, formatDurationMs, formatTokens, formatUsd, turnTotalsOf } from '../lib/spend'
import AnswerMeta from './AnswerMeta'
import AnswerText from './AnswerText'

/** How one voice is shown: label, icon and token-based colour classes (border, text, soft background). */
export type VoiceMeta = {
  label: string
  Icon: LucideIcon
  accent: string
  border: string
  text: string
  soft: string
}

type VoiceLook = { Icon: LucideIcon; border: string; text: string; soft: string }

const VOICE_LOOKS: Record<string, VoiceLook> = {
  lead: { Icon: Compass, border: 'border-l-voice-lead', text: 'text-voice-lead', soft: 'bg-voice-lead/10' },
  critic: { Icon: ShieldAlert, border: 'border-l-voice-critic', text: 'text-voice-critic', soft: 'bg-voice-critic/10' },
  ux: { Icon: Palette, border: 'border-l-voice-ux', text: 'text-voice-ux', soft: 'bg-voice-ux/10' },
  marketing: {
    Icon: Megaphone,
    border: 'border-l-voice-marketing',
    text: 'text-voice-marketing',
    soft: 'bg-voice-marketing/10',
  },
}

const FALLBACK_LOOK: VoiceLook = {
  Icon: Bot,
  border: 'border-l-voice-other',
  text: 'text-voice-other',
  soft: 'bg-voice-other/10',
}

function capitalise(id: string): string {
  if (!id) return 'Voice'
  return id.charAt(0).toUpperCase() + id.slice(1)
}

/** The label, icon and colour classes of a voice id; condenser and unknown voices get a neutral look. */
export function voiceMeta(voice: string): VoiceMeta {
  const key = (voice ?? '').trim()
  const look = Object.prototype.hasOwnProperty.call(VOICE_LOOKS, key) ? VOICE_LOOKS[key] : FALLBACK_LOOK
  return {
    label: capitalise(key),
    Icon: look.Icon,
    border: look.border,
    text: look.text,
    soft: look.soft,
    accent: `${look.border} ${look.text} ${look.soft}`,
  }
}

function timeOf(created: string): string {
  if (!created) return ''
  const d = new Date(created)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

function totalsTextOf(turn: Turn): string | undefined {
  const totals = turnTotalsOf(turn)
  if (!totals) return undefined
  return `${formatCalls(totals.calls)} · ${formatTokens(totals.inputTokens)} in / ${formatTokens(
    totals.outputTokens,
  )} out · ${formatUsd(totals.costUsd)} · ${formatDurationMs(totals.durationMs)}`
}

function ToolRow({ turn, time }: { turn: Turn; time: string }) {
  const [open, setOpen] = useState(false)
  const firstLine = turn.content.split('\n')[0] ?? ''
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <div className="flex flex-col gap-1 rounded-control px-2 py-1 text-xs text-fg-subtle">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-8 w-full min-w-0 items-center gap-2 rounded-control text-left hover:text-fg-muted"
      >
        <Wrench className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        {turn.voice && <span className="shrink-0 font-medium">{turn.voice}</span>}
        <span className="min-w-0 flex-1 truncate font-mono">{firstLine}</span>
        {time && <span className="shrink-0">{time}</span>}
        <Chevron className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && (
        <pre className="max-h-64 overflow-auto rounded-control border border-border bg-surface-muted p-2 font-mono text-xs whitespace-pre-wrap break-words text-fg-muted">
          {turn.content}
        </pre>
      )}
    </div>
  )
}

/** Props of one rendered turn. */
export type TurnViewProps = { turn: Turn }

function TurnViewImpl({ turn }: TurnViewProps) {
  const time = useMemo(() => timeOf(turn.created), [turn.created])
  const groups = useMemo(() => groupProvenance(turn.content), [turn.content])
  const totals = useMemo(() => totalsTextOf(turn), [turn])
  const meta = useMemo(() => voiceMeta(turn.voice), [turn.voice])

  if (turn.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="w-full min-w-0 rounded-card border border-accent/20 bg-accent-soft px-4 py-3 text-fg md:max-w-[80%]">
          <div className="mb-1.5 flex items-center gap-2 text-xs">
            <User className="h-4 w-4 text-accent" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-semibold">Frank</span>
            {time && <span className="ml-auto text-fg-subtle">{time}</span>}
          </div>
          <AnswerText text={turn.content} />
          <AnswerMeta groups={groups} />
        </div>
      </div>
    )
  }

  if (turn.role === 'tool') {
    return <ToolRow turn={turn} time={time} />
  }

  const Icon = meta.Icon
  return (
    <article className={`w-full min-w-0 rounded-card border border-l-4 border-border ${meta.border} bg-surface px-4 py-3`}>
      <header className="mb-2 flex min-w-0 items-center gap-2">
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control ${meta.soft} ${meta.text}`}>
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="text-sm font-semibold text-fg">{meta.label}</span>
        {turn.model && <span className="min-w-0 truncate text-xs text-fg-subtle">{turn.model}</span>}
        {time && <span className="ml-auto shrink-0 text-xs text-fg-subtle">{time}</span>}
      </header>
      <div className="min-w-0 text-fg">
        <AnswerText text={turn.content} />
      </div>
      <AnswerMeta groups={groups} totals={totals} />
    </article>
  )
}

/** Renders one turn: Frank as an accent-tinted card on the right, voices as cards with icon, name and model, both as markdown with one compact meta row; tool notes as a compact row. */
const TurnView = memo(TurnViewImpl)

export default TurnView
