import type { InboxEscalation, RunSummary } from '../api/types'

/** Shown for runs that are not waiting on a human. */
export const NO_ESCALATION = '—'

/** Shown for waiting runs whose escalation class cannot be joined. */
export const UNKNOWN_ESCALATION = 'unknown'

/** True when the run waits on a human (waiting escalation id or status waiting_human). */
export function isWaitingRun(run: RunSummary): boolean {
  const id = run.waitingEscalationId
  return (typeof id === 'string' && id.trim() !== '') || run.status === 'waiting_human'
}

/** The escalation class of a run joined with the inbox by waiting escalation id (runId as fallback); `inbox` null means the inbox failed to load. */
export function escalationClassOf(run: RunSummary, inbox: readonly InboxEscalation[] | null): string {
  if (!isWaitingRun(run)) return NO_ESCALATION
  if (inbox === null) return UNKNOWN_ESCALATION
  const id = run.waitingEscalationId
  if (id && id.trim() !== '') {
    const byId = inbox.find((e) => e.id === id)
    if (byId) return byId.escalationClass || UNKNOWN_ESCALATION
  }
  const byRun = inbox.find((e) => e.runId === run.runId)
  return byRun ? byRun.escalationClass || UNKNOWN_ESCALATION : UNKNOWN_ESCALATION
}
