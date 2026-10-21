/** What the action queue shows for one action. */
export type ActionDisplayState = 'proposed' | 'approved' | 'executed' | 'failed' | 'rejected' | 'unknown'

/** The explicit buttons an action can offer. */
export type ActionButton = 'approve' | 'reject'

/** The subset of the room action JSON these helpers read. */
export interface ActionLike {
  status: string
  exitCode?: number | null
  error?: string | null
  outputTail?: string | null
}

function errorText(a: ActionLike): string {
  return typeof a.error === 'string' ? a.error.trim() : ''
}

function failedExit(a: ActionLike): boolean {
  return typeof a.exitCode === 'number' && a.exitCode !== 0
}

/** Maps an action (also the result of approve or reject) to its display state; executed with a non-zero exit or an error shows as failed. */
export function displayState(a: ActionLike): ActionDisplayState {
  switch (a.status) {
    case 'failed':
      return 'failed'
    case 'executed':
      return failedExit(a) || errorText(a) !== '' ? 'failed' : 'executed'
    case 'rejected':
      return 'rejected'
    case 'approved':
      return errorText(a) !== '' ? 'failed' : 'approved'
    case 'proposed':
      return 'proposed'
    default:
      return 'unknown'
  }
}

/** True for the final states executed, failed and rejected. */
export function isTerminal(s: ActionDisplayState): boolean {
  return s === 'executed' || s === 'failed' || s === 'rejected'
}

/** The buttons to render: approve and reject only for a proposed action while no request is pending. */
export function allowedButtons(a: ActionLike, pending = false): ActionButton[] {
  if (pending) return []
  return displayState(a) === 'proposed' ? ['approve', 'reject'] : []
}

/** True when the output tail is shown (only after execution). */
export function showsOutput(s: ActionDisplayState): boolean {
  return s === 'executed' || s === 'failed'
}

/** The status word, with the exit code or a cut error text for failed actions. */
export function statusText(a: ActionLike): string {
  const s = displayState(a)
  if (s !== 'failed') return s
  if (failedExit(a)) return `failed (exit ${a.exitCode})`
  const err = errorText(a)
  if (err !== '') return `failed: ${err.slice(0, 80)}`
  if (typeof a.exitCode === 'number') return `failed (exit ${a.exitCode})`
  return 'failed'
}
