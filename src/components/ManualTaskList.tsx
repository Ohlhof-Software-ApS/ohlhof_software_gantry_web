import { useCallback, useEffect, useState } from 'react'
import { Check, ListChecks, X } from 'lucide-react'
import { listManualTasks, setManualTaskState } from '../api/client'
import type { ManualTask, ManualTaskState } from '../api/types'
import { changeManualTaskState, countOpen, groupByRun, taskHeading } from '../lib/manualTasks'
import { EmptyState, ErrorState, LoadingSkeleton } from './PanelStates'

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50'

const DISMISS_BUTTON =
  'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent'

/** Props of the manual task list: an external refresh key and the open count report. */
export type ManualTaskListProps = { refreshKey?: number; onCount?: (n: number) => void }

/** The open manual tasks from finished runs, grouped by run, with Done and Dismiss buttons that only change the task state; list and card errors are dismissable. */
export function ManualTaskList({ refreshKey = 0, onCount }: ManualTaskListProps) {
  const [tasks, setTasks] = useState<ManualTask[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({})
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((v) => v + 1), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    listManualTasks()
      .then((res) => {
        if (!active) return
        setTasks(Array.isArray(res.tasks) ? res.tasks : [])
        setError(null)
      })
      .catch((err: unknown) => {
        if (active) setError(messageOf(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshKey, tick])

  useEffect(() => {
    if (tasks) onCount?.(countOpen(tasks))
  }, [tasks, onCount])

  function clearCardError(key: string) {
    setCardErrors((e) => {
      const next = { ...e }
      delete next[key]
      return next
    })
  }

  function clearListError() {
    setError(null)
  }

  async function changeState(task: ManualTask, state: Exclude<ManualTaskState, 'open'>) {
    const key = String(task.id)
    if (pending[key]) return
    setPending((p) => ({ ...p, [key]: true }))
    clearCardError(key)
    try {
      const remaining = await changeManualTaskState(tasks ?? [], task.id, state, setManualTaskState)
      setTasks(remaining)
      reload()
    } catch (err) {
      setCardErrors((e) => ({ ...e, [key]: messageOf(err) }))
    } finally {
      setPending((p) => {
        const next = { ...p }
        delete next[key]
        return next
      })
    }
  }

  const listError = error ? (
    <div className="flex min-w-0 items-start gap-2">
      <div className="min-w-0 flex-1">
        <ErrorState message={error} onRetry={reload} />
      </div>
      <button type="button" onClick={clearListError} aria-label="Dismiss error" className={DISMISS_BUTTON}>
        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  ) : null

  const groups = tasks ? groupByRun(tasks) : []
  const open = tasks ? countOpen(tasks) : null

  let body
  if (tasks === null && listError) body = listError
  else if (tasks === null) body = <LoadingSkeleton rows={2} />
  else if (groups.length === 0)
    body = (
      <EmptyState
        icon={ListChecks}
        title="No open manual tasks"
        hint="Manual tasks from finished runs appear here until you mark them done or dismiss them."
      />
    )
  else
    body = (
      <div className="flex min-w-0 flex-col gap-3">
        {groups.map((g) => (
          <div key={g.runId || '(no run)'} className="flex min-w-0 flex-col gap-2">
            <div className="min-w-0 truncate font-mono text-xs text-fg-subtle" title={g.runId || 'unknown run'}>
              {g.runId || 'unknown run'}
            </div>
            {g.tasks.map((t) => {
              const key = String(t.id)
              const busy = !!pending[key]
              const kind = (t.kind ?? '').trim() || 'other'
              const cardError = cardErrors[key]
              return (
                <article
                  key={key}
                  className="flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface p-3"
                >
                  <div className="min-w-0 truncate text-xs text-fg-muted" title={taskHeading(t)}>
                    {taskHeading(t)}
                  </div>
                  <p className="min-w-0 text-sm whitespace-pre-wrap break-words text-fg">{t.text}</p>
                  <div className="flex min-w-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void changeState(t, 'done')}
                      disabled={busy}
                      aria-label={`Mark ${kind} task done`}
                      className={`${BUTTON} bg-accent text-accent-fg hover:bg-accent-hover`}
                    >
                      <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      Done
                    </button>
                    <button
                      type="button"
                      onClick={() => void changeState(t, 'dismissed')}
                      disabled={busy}
                      aria-label={`Dismiss ${kind} task`}
                      className={`${BUTTON} border border-border bg-surface text-fg hover:bg-surface-muted`}
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      Dismiss
                    </button>
                  </div>
                  {cardError && (
                    <div role="alert" className="flex min-w-0 items-center gap-2 text-xs text-danger">
                      <p className="min-w-0 flex-1 break-words">{cardError}</p>
                      <button
                        type="button"
                        onClick={() => clearCardError(key)}
                        aria-label="Dismiss error"
                        className={DISMISS_BUTTON}
                      >
                        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ))}
      </div>
    )

  return (
    <section className="flex min-w-0 flex-col gap-2" aria-busy={loading}>
      <h2 className="text-sm font-semibold text-fg">
        Manual tasks <span className="font-normal text-fg-subtle tabular-nums">{open === null ? '' : open}</span>
      </h2>
      {tasks !== null && listError}
      {body}
    </section>
  )
}

export default ManualTaskList
