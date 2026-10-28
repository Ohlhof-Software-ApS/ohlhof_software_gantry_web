import type { ManualTaskState } from '../api/types'

export type { ManualTaskState } from '../api/types'

/** The structural shape of a manual task the helpers read (compatible with the API `ManualTask`). */
export interface ManualTaskLike {
  id: number | string
  runId: string
  kind: string
  target: string
  text: string
  state: string
}

/** The open tasks of one run, in input order. */
export interface ManualTaskGroup<T> {
  runId: string
  tasks: T[]
}

/** Only the tasks in state open (trimmed, case-insensitive); never mutates the input. */
export function openTasks<T extends ManualTaskLike>(tasks: readonly T[]): T[] {
  return tasks.filter((t) => String(t.state ?? '').trim().toLowerCase() === 'open')
}

/** The open tasks grouped by run, newest run id first, the empty run id last; input order kept inside a group. */
export function groupByRun<T extends ManualTaskLike>(tasks: readonly T[]): ManualTaskGroup<T>[] {
  const byRun = new Map<string, T[]>()
  for (const t of openTasks(tasks)) {
    const key = String(t.runId ?? '').trim()
    const list = byRun.get(key)
    if (list) list.push(t)
    else byRun.set(key, [t])
  }
  const keys = [...byRun.keys()].sort((a, b) => {
    if (a === b) return 0
    if (a === '') return 1
    if (b === '') return -1
    return a < b ? 1 : -1
  })
  return keys.map((runId) => ({ runId, tasks: byRun.get(runId) ?? [] }))
}

/** A new list without the task whose id matches `id` as a string; never mutates the input. */
export function withoutTask<T extends ManualTaskLike>(tasks: readonly T[], id: number | string): T[] {
  const key = String(id)
  return tasks.filter((t) => String(t.id) !== key)
}

/** The number of open tasks. */
export function countOpen(tasks: readonly ManualTaskLike[]): number {
  return openTasks(tasks).length
}

function badgePart(n: number | null | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
}

/** The inbox badge count: waiting escalations plus open manual tasks; missing, non-finite or negative parts count as 0. */
export function inboxBadgeCount(
  waitingEscalations: number | null | undefined,
  openManualTasks: number | null | undefined,
): number {
  return badgePart(waitingEscalations) + badgePart(openManualTasks)
}

/** The card heading of a task: kind plus ` · target` when set; `other` for a blank kind. */
export function taskHeading(t: ManualTaskLike): string {
  const kind = String(t.kind ?? '').trim() || 'other'
  const target = String(t.target ?? '').trim()
  return target ? `${kind} · ${target}` : kind
}

/** The API call that changes the state of one task (`setManualTaskState` in the app, a stub in tests). */
export type ManualTaskStateSetter = (id: number | string, state: ManualTaskState) => Promise<unknown>

/** Changes the state of task `id` through `setter` and returns the remaining open tasks; on failure the input stays untouched and an Error with the failure message is thrown. */
export async function changeManualTaskState<T extends ManualTaskLike>(
  tasks: readonly T[],
  id: number | string,
  state: ManualTaskState,
  setter: ManualTaskStateSetter,
): Promise<T[]> {
  try {
    await setter(id, state)
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : String(err))
  }
  return openTasks(withoutTask(tasks, id))
}
