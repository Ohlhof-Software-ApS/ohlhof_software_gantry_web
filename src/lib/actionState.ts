/** What the action queue shows for one action. */
export type ActionDisplayState = 'proposed' | 'approved' | 'executed' | 'failed' | 'rejected' | 'unknown'

/** The explicit buttons an action can offer; confirm replaces approve for dangerous actions. */
export type ActionButton = 'approve' | 'confirm' | 'reject'

/** The subset of the room action JSON these helpers read. */
export interface ActionLike {
  status: string
  exitCode?: number | null
  error?: string | null
  outputTail?: string | null
  kind?: string
  dangerous?: boolean
  params?: Record<string, unknown> | null
  diff?: string
  newFile?: boolean
}

function errorText(a: ActionLike): string {
  return typeof a.error === 'string' ? a.error.trim() : ''
}

function failedExit(a: ActionLike): boolean {
  return typeof a.exitCode === 'number' && a.exitCode !== 0
}

function truthy(v: unknown): boolean {
  if (v === true || v === 1) return true
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    return s === 'true' || s === '1'
  }
  return false
}

function param(a: ActionLike, key: string): unknown {
  return a.params ? a.params[key] : undefined
}

function stringParam(a: ActionLike, key: string): string | null {
  const v = param(a, key)
  return typeof v === 'string' ? v : null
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

/** True when the action is marked dangerous (top-level or in params; true, 'true' and '1' count). */
export function isDangerous(a: ActionLike): boolean {
  return truthy(a.dangerous) || truthy(param(a, 'dangerous'))
}

/** The buttons to render for a proposed action while no request is pending: confirm and reject when dangerous, else approve and reject. */
export function allowedButtons(a: ActionLike, pending = false): ActionButton[] {
  if (pending) return []
  if (displayState(a) !== 'proposed') return []
  return isDangerous(a) ? ['confirm', 'reject'] : ['approve', 'reject']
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

/** The exact command line of a command action, or null for other kinds. */
export function commandLineOf(a: ActionLike): string | null {
  if (a.kind !== 'command') return null
  return stringParam(a, 'command')
}

/** The working directory of a command action, or null for other kinds. */
export function workingDirOf(a: ActionLike): string | null {
  if (a.kind !== 'command') return null
  return stringParam(a, 'cwd')
}

/** Path, new-file flag and diff of a write_file action (params first, then top-level fields), or null for other kinds. */
export function writeTargetOf(a: ActionLike): { path: string; newFile: boolean; diff: string } | null {
  if (a.kind !== 'write_file') return null
  const path = stringParam(a, 'path') ?? ''
  const rawNew = param(a, 'newFile')
  const newFile = rawNew !== undefined && rawNew !== null ? truthy(rawNew) : truthy(a.newFile)
  const rawDiff = param(a, 'diff')
  const diff = typeof rawDiff === 'string' ? rawDiff : typeof a.diff === 'string' ? a.diff : ''
  return { path, newFile, diff }
}

/** The colour class of one unified diff line: headers and hunks are hunk, other plus lines add, minus lines del. */
export function diffLineClass(line: string): 'add' | 'del' | 'hunk' | 'ctx' {
  if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) return 'hunk'
  if (line.startsWith('+')) return 'add'
  if (line.startsWith('-')) return 'del'
  return 'ctx'
}

/** The approve body of a button press: `{confirm: true}` for the confirm button on a dangerous proposed action, undefined for a plain approve and every other case. */
export function approveCallFor(a: ActionLike, button: ActionButton): { confirm: true } | undefined {
  if (button !== 'confirm') return undefined
  return allowedButtons(a).includes('confirm') ? { confirm: true } : undefined
}
