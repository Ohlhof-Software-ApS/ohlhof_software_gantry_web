import { useRef, useState } from 'react'
import { ApiError, answerEscalation, draftEscalation } from '../api/client'
import type { AnswerRequest, InboxEscalation, RoomAction } from '../api/types'

const CLASS_STYLES: Record<string, string> = {
  contract_change: 'bg-red-100 text-red-800 border-red-300',
  security_rule: 'bg-red-100 text-red-800 border-red-300',
  shared_vs_split: 'bg-violet-100 text-violet-800 border-violet-300',
  unmeasured_external_behaviour: 'bg-sky-100 text-sky-800 border-sky-300',
  env_failure: 'bg-orange-100 text-orange-800 border-orange-300',
  manifest_change: 'bg-amber-100 text-amber-800 border-amber-300',
  ci_config_change: 'bg-amber-100 text-amber-800 border-amber-300',
  capture_approval: 'bg-teal-100 text-teal-800 border-teal-300',
  cost_fuse: 'bg-rose-100 text-rose-800 border-rose-300',
  merge_conflict: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300',
  call_failure: 'bg-orange-100 text-orange-800 border-orange-300',
  review_red: 'bg-red-100 text-red-800 border-red-300',
}

const DEFAULT_CLASS_STYLE = 'bg-neutral-100 text-neutral-800 border-neutral-300'

const LONG_CONTEXT_CHARS = 400

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'unauthorized – open settings and enter the token'
    if (err.status === 404) return `unknown escalation (${err.message})`
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

function formatTime(raw: string | null): string {
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString()
}

/** Props of one escalation card: the inbox item, the current room and a callback after the answer was proposed. */
export type EscalationCardProps = {
  item: InboxEscalation
  roomId: string
  onSubmitted?: (action: RoomAction) => void
}

/** One waiting escalation: run, class, question, context, options and recommendation, with lead draft and answer proposal. */
export function EscalationCard({ item, roomId, onSubmitted }: EscalationCardProps) {
  const options = Array.isArray(item.options) ? item.options : []
  const recommended = options.find((o) => o.id === item.recommendation) ?? null

  const [text, setText] = useState('')
  const [option, setOption] = useState<string>(recommended ? recommended.id : '')
  const [drafting, setDrafting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedAction, setSubmittedAction] = useState<RoomAction | null>(null)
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
      setText(res.draft ?? '')
    } catch (err) {
      setError(describeError(err))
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
      setError(describeError(err))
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
    <article className="flex w-full flex-col gap-2 rounded border border-neutral-200 bg-white p-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{runName || item.runId}</div>
          <div className="break-all font-mono text-xs text-neutral-500">{item.runId}</div>
          {(item.step || created) && (
            <div className="flex flex-wrap gap-x-2 text-xs text-neutral-500">
              {item.step && <span>step {item.step}</span>}
              {created && <span>{created}</span>}
            </div>
          )}
        </div>
        <span
          className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${CLASS_STYLES[item.escalationClass] ?? DEFAULT_CLASS_STYLE}`}
        >
          {item.escalationClass || 'other'}
        </span>
      </div>

      <p className="whitespace-pre-wrap break-words text-sm font-semibold">{item.question}</p>

      {context.trim() !== '' && (
        <details open={contextShort} className="rounded bg-neutral-50 px-2 py-1">
          <summary className="cursor-pointer text-xs text-neutral-600">Context</summary>
          <div className="mt-1 whitespace-pre-wrap break-words text-xs text-neutral-800">{context}</div>
        </details>
      )}

      {item.recommendation && (
        <p className="text-xs text-neutral-700">
          Gantry recommends: <span className="font-semibold">{recommended ? recommended.label : item.recommendation}</span>
        </p>
      )}

      {options.length > 0 && (
        <fieldset className="flex flex-col gap-1" disabled={pending || readOnly}>
          <legend className="mb-1 text-xs font-medium text-neutral-600">Option</legend>
          {options.map((o) => (
            <label key={o.id} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name={`option-${item.id}`}
                value={o.id}
                checked={option === o.id}
                onChange={() => setOption(o.id)}
                className="mt-1"
              />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{o.label || o.id}</span>
                {o.id === item.recommendation && (
                  <span className="ml-1 rounded bg-emerald-100 px-1 text-[11px] text-emerald-800">recommended</span>
                )}
                {o.consequence && <span className="block text-xs text-neutral-500">{o.consequence}</span>}
              </span>
            </label>
          ))}
          <label className="flex items-start gap-2 text-sm text-neutral-600">
            <input
              type="radio"
              name={`option-${item.id}`}
              value=""
              checked={option === ''}
              onChange={() => setOption('')}
              className="mt-1"
            />
            <span>No option (text only)</span>
          </label>
        </fieldset>
      )}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={pending || readOnly}
        rows={4}
        placeholder="Answer text (optional when an option is picked)"
        className="w-full resize-y rounded border border-neutral-300 px-2 py-1 text-sm disabled:bg-neutral-100"
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void askDraft()}
          disabled={pending || readOnly}
          className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300 disabled:opacity-50"
        >
          {drafting ? 'Drafting…' : 'Ask lead for draft'}
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSubmit}
          className="rounded bg-neutral-900 px-3 py-1 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {submitting ? 'Submitting…' : 'Submit answer'}
        </button>
      </div>

      {error && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
      {submittedAction && (
        <div className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-sm text-emerald-800" aria-live="polite">
          Answer proposed as action #{submittedAction.id}. It awaits your approval in the action queue; nothing has been
          executed yet.
        </div>
      )}
    </article>
  )
}

export default EscalationCard
