/** The idle delay in milliseconds before an in-progress draft is committed. */
export const DRAFT_COMMIT_IDLE_MS = 300

/** Why a draft is committed; `roomSwitch` also covers unmount of the composer. */
export type DraftCommitReason = 'idle' | 'blur' | 'roomSwitch' | 'send'

/** Injectable timers; the handle stays `unknown` so it works in Node and in browsers. */
export interface TimerApi {
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

/** The real timers, looked up on `globalThis` at call time so fake timers in tests apply. */
export const defaultTimers: TimerApi = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/** True when `text` differs from `lastCommitted` (exact compare, no trimming). */
export function shouldCommit(text: string, lastCommitted: string): boolean {
  return text !== lastCommitted
}

/** The commit timing rules of one composer: idle commit, immediate flushes and external resync. */
export interface DraftCommitter {
  /** Records the current local text and restarts the idle timer; never commits synchronously. */
  change(text: string): void
  /** Cancels the idle timer, commits the current text if it changed and returns the current text. */
  flush(reason: Exclude<DraftCommitReason, 'idle'>): string
  /** Resyncs to an outside change of the committed draft; returns the text to show, or null for an echo. */
  external(committed: string): string | null
  /** Like `external`, but keeps uncommitted local typing: returns null for an echo or while the local text differs from the last commit. */
  resync(committed: string): string | null
  /** Clears the pending idle timer without committing. */
  cancel(): void
  /** The current local text. */
  current(): string
  /** The last committed text. */
  lastCommitted(): string
}

/** Creates a reusable draft committer; `initial` is both the current and the last committed text. */
export function createDraftCommitter(opts: {
  initial: string
  commit: (text: string, reason: DraftCommitReason) => void
  idleMs?: number
  timers?: TimerApi
}): DraftCommitter {
  const idleMs = opts.idleMs ?? DRAFT_COMMIT_IDLE_MS
  const timers = opts.timers ?? defaultTimers
  let current = opts.initial
  let last = opts.initial
  let handle: unknown = null
  let pending = false

  const clear = () => {
    if (pending) {
      timers.clearTimeout(handle)
      handle = null
      pending = false
    }
  }

  const commitNow = (reason: DraftCommitReason) => {
    if (!shouldCommit(current, last)) return
    last = current
    opts.commit(current, reason)
  }

  const external = (committed: string): string | null => {
    if (committed === last) return null
    clear()
    last = committed
    current = committed
    return committed
  }

  return {
    change(text) {
      current = text
      clear()
      pending = true
      handle = timers.setTimeout(() => {
        handle = null
        pending = false
        commitNow('idle')
      }, idleMs)
    },
    flush(reason) {
      clear()
      commitNow(reason)
      return current
    },
    external,
    resync(committed) {
      if (committed === last) return null
      if (shouldCommit(current, last)) return null
      return external(committed)
    },
    cancel() {
      clear()
    },
    current: () => current,
    lastCommitted: () => last,
  }
}
