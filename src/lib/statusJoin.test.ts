import { describe, it, expect } from 'vitest'
import type { InboxEscalation, RunSummary } from '../api/types'
import { NO_ESCALATION, UNKNOWN_ESCALATION, escalationClassOf } from './statusJoin'

function run(partial: Partial<RunSummary> = {}): RunSummary {
  return {
    runId: 'r1',
    status: 'running',
    workspace: 'w',
    run: 'x',
    createdAt: '',
    startedAt: null,
    updatedAt: '',
    spentUsd: 0,
    estimateUsd: 0,
    steps: null,
    waitingEscalationId: null,
    pid: null,
    ...partial,
  }
}

function esc(partial: Partial<InboxEscalation> = {}): InboxEscalation {
  return {
    id: 'r1.e1',
    runId: 'r1',
    workspace: 'w',
    run: 'x',
    escalationClass: 'review_red',
    question: '',
    context: '',
    options: [],
    recommendation: '',
    signature: '',
    step: null,
    createdAt: null,
    ...partial,
  }
}

describe('escalationClassOf', () => {
  it('returns the no-escalation mark for runs that are not waiting', () => {
    expect(escalationClassOf(run(), [esc()])).toBe(NO_ESCALATION)
    expect(escalationClassOf(run(), null)).toBe(NO_ESCALATION)
  })

  it('joins by waiting escalation id', () => {
    const inbox = [esc({ id: 'r1.e1', escalationClass: 'cost_fuse' }), esc({ id: 'r1.e2', escalationClass: 'merge_conflict' })]
    const r = run({ status: 'waiting_human', waitingEscalationId: 'r1.e2' })
    expect(escalationClassOf(r, inbox)).toBe('merge_conflict')
  })

  it('falls back to the run id', () => {
    const inbox = [esc({ id: 'other', runId: 'r1', escalationClass: 'env_failure' })]
    expect(escalationClassOf(run({ waitingEscalationId: 'r1.e9' }), inbox)).toBe('env_failure')
    expect(escalationClassOf(run({ status: 'waiting_human' }), inbox)).toBe('env_failure')
  })

  it('returns unknown when nothing joins', () => {
    const r = run({ status: 'waiting_human', waitingEscalationId: 'r1.e1' })
    expect(escalationClassOf(r, [esc({ id: 'r2.e1', runId: 'r2' })])).toBe(UNKNOWN_ESCALATION)
    expect(escalationClassOf(r, [])).toBe(UNKNOWN_ESCALATION)
  })

  it('returns unknown for waiting runs when the inbox is missing', () => {
    expect(escalationClassOf(run({ status: 'waiting_human', waitingEscalationId: 'r1.e1' }), null)).toBe(UNKNOWN_ESCALATION)
  })
})
