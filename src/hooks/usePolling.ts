import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'

/** The state a polling hook exposes: latest data, last error, in-flight flag and a manual refresh. */
export interface PollingState<T> {
  /** The latest loaded data. */
  data: T | undefined
  /** The last error as a message, null after a successful load. */
  error: string | null
  /** The last error as ApiError (status kept), null when the last error was not an ApiError or the last load succeeded. */
  apiError: ApiError | null
  /** True while a load is in flight. */
  loading: boolean
  /** Triggers a load now (ignored while one is in flight). */
  refresh: () => void
}

function messageOf(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}

/** Runs `load` once immediately and then every `intervalMs`; never overlaps requests and restarts when `deps` change. */
export function usePolling<T>(
  load: () => Promise<T>,
  intervalMs: number,
  deps: ReadonlyArray<unknown> = [],
): PollingState<T> {
  const loadRef = useRef(load)
  const tickRef = useRef<() => void>(() => {})
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let alive = true
    let busy = false
    const tick = () => {
      if (!alive || busy) return
      busy = true
      setLoading(true)
      loadRef
        .current()
        .then((res) => {
          if (!alive) return
          setData(res)
          setError(null)
          setApiError(null)
        })
        .catch((e: unknown) => {
          if (!alive) return
          setError(messageOf(e))
          setApiError(e instanceof ApiError ? e : null)
        })
        .finally(() => {
          busy = false
          if (alive) setLoading(false)
        })
    }
    tickRef.current = tick
    tick()
    const id = setInterval(tick, intervalMs)
    return () => {
      alive = false
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, ...deps])

  const refresh = useCallback(() => tickRef.current(), [])

  return { data, error, apiError, loading, refresh }
}

export default usePolling
