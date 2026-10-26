import { useRef, useState } from 'react'
import { Check, LoaderCircle, Send, Sparkles, Star, TriangleAlert } from 'lucide-react'
import { answerEscalation, draftEscalation } from '../api/client'
import type { AnswerRequest, InboxEscalation, RoomAction } from '../api/types'
import { draftFormFromResponse, hasDraftReasoning } from '../lib/draftForm'

const RED = 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900'
const ORANGE =
  'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-900'
const AMBER = 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'

const CLASS_STYLES: Record<string, string> = {
  contract_change: RED,
  security_rule: RED,
  shared_vs_split:
    'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-900',
  unmeasured_external_behaviour:
    'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-900',
  env_failure: ORANGE,
  manifest_change: AMBER,
  ci_config_change: AMBER,
  capture_approval: 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-900',
  cost_fuse: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900',
  merge_conflict:
    'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-900',
  call_failure: ORANGE,
  review_red: RED,
}

const DEFAULT_CLASS_STYLE =
  'bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700'

const LONG_CONTEXT_CHARS = 400

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function formatTime(raw: string | null): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

/** Props of one escalation card: the inbox item, the current room and a callback after the answer was proposed. */
export type EscalationCardProps = {
  item: InboxEscalation
  roomId: string
  onSubmitted?: (action: RoomAction) => void
}

/** One waiting escalation: run, class, question, context, option chips and recommendation, with lead draft (answer text only, option preselected) and answer proposal. */
export function EscalationCard({ item, roomId, onSubmitted }: EscalationCardProps) {
  const options = Array.isArray(item.options) ? item.options : []
  const recommended = options.find((o) => o.id === item.recommendation) ?? null

  const [text, setText] = useState('')
  const [option, setOption] = useState<string>(recommended ? recommended.id : '')
  const [drafting, setDrafting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedAction, setSubmittedAction] = useState<RoomAction | null>(null)
  const [reasoningAdded, setReasoningAdded] = useState(false)
  const busyRef = useRef(false)

  const pending = drafting || submitting
  const readOnly = submittedAction !== null
  const canSubmit = !pending && !readOnly && (text.trim() !== '' || option !== '')

  async function askDraft() {
    if (busyRef.current || readOnly) return
    busyRef.current = true
    setDrafting(true)
    setError(null)
    try {
      const res = await draftEscalation(item.id, roomId)
      const form = draftFormFromResponse(
        res,
        option,
        options.map((o) => o.id),
      )
      setText(form.text)
      setOption(form.option)
      setReasoningAdded(hasDraftReasoning(form))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      busyRef.current = false
      setDrafting(false)
    }
  }

  async function submit() {
    if (busyRef.current || readOnly) return
    const trimmed = text.trim()
    if (!trimmed && !option) return
    busyRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      const req: AnswerRequest = { room: roomId }
      if (trimmed) req.text = trimmed
      if (option) req.option = option
      const res = await answerEscalation(item.id, req)
      setSubmittedAction(res.action)
      onSubmitted?.(res.action)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      busyRef.current = false
      setSubmitting(false)
    }
  }

  const context = item.context ?? ''
  const contextShort = context.length <= LONG_CONTEXT_CHARS
  const runName = [item.workspace, item.run].filter((s) => s && s.trim() !== '').join(' / ')
  const created = formatTime(item.createdAt)

  return (
    <article className="flex w-full flex-col gap-3 rounded-card border border-border bg-surface p-3">
      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-fg">{runName || item.runId}</div>
          <div className="font-mono text-xs break-all text-fg-subtle">{item.runId}</div>
          {(item.step || created) && (
            <div className="flex flex-wrap gap-x-2 text-xs text-fg-subtle">
              {item.step && <span>step {item.step}</span>}
              {created && <span>{created}</span>}
            </div>
          )}
        </div>
        <span
          className={`rounded-badge border px-1.5 py-px font-mono text-[11px] ${
            CLASS_STYLES[item.escalationClass] ?? DEFAULT_CLASS_STYLE
          }`}
        >
          {item.escalationClass || 'other'}
        </span>
      </header>

      <p className="text-sm font-semibold whitespace-pre-wrap break-words text-fg">{item.question}</p>

      {context.trim() !== '' && (
        <details open={contextShort} className="rounded-control bg-surface-muted px-2.5 py-1.5">
          <summary className="cursor-pointer text-xs font-medium text-fg-muted">Context</summary>
          <div className="mt-1 text-xs whitespace-pre-wrap break-words text-fg">{context}</div>
        </details>
      )}

      {item.recommendation && !recommended && (
        <p className="text-xs text-fg-muted">
          Gantry recommends: <span className="font-semibold text-fg">{item.recommendation}</span>
        </p>
      )}

      {options.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-fg-muted">Option (click again for text only)</span>
          <div role="radiogroup" aria-label="Answer option" className="flex flex-col gap-1.5">
            {options.map((o) => {
              const active = option === o.id
              const rec = o.id === item.recommendation
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={pending || readOnly}
                  onClick={() => setOption(active ? '' : o.id)}
                  className={`flex min-h-10 w-full flex-col items-start gap-0.5 rounded-control border px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? 'border-accent bg-accent-soft text-fg ring-1 ring-accent'
                      : rec
                        ? 'border-accent/40 bg-surface text-fg hover:bg-surface-muted'
                        : 'border-border bg-surface text-fg hover:bg-surface-muted'
                  }`}
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="min-w-0 flex-1 font-medium">{o.label || o.id}</span>
                    {rec && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-badge bg-accent-soft px-1.5 text-[11px] font-medium text-accent">
                        <Star className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        recommended
                      </span>
                    )}
                  </span>
                  {o.consequence && <span className="text-xs text-fg-subtle">{o.consequence}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={pending || readOnly}
        rows={4}
        aria-label="Answer text"
        placeholder="Answer text (optional when an option is picked)"
        className="w-full resize-y rounded-control border border-border bg-bg px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none disabled:opacity-60"
      />
      {reasoningAdded && <p className="text-xs text-fg-muted">Lead's reasoning was added to the conversation.</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void askDraft()}
          disabled={pending || readOnly}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
        >
          {drafting ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {drafting ? 'Drafting…' : 'Ask lead for draft'}
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSubmit}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-control bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
        >
          {submitting ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {submitting ? 'Proposing…' : 'Propose answer'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-sm text-danger"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}
      {submittedAction && (
        <div
          aria-live="polite"
          className="flex items-start gap-2 rounded-control border border-success/30 bg-success/10 px-2.5 py-1.5 text-sm text-success"
        >
          <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0">
            Proposed as action #{submittedAction.id}. It awaits your approval in Actions; nothing has run yet.
          </span>
        </div>
      )}
    </article>
  )
}

export default EscalationCard
