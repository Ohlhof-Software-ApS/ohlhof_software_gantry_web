import { useCallback, useEffect, useRef, useState } from 'react'

/** The state a polling hook exposes: latest data, last error, in-flight flag and a manual refresh. */
export interface PollingState<T> {
  data: T | undefined
  error: string | null
  loading: boolean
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
        })
        .catch((e: unknown) => {
          if (alive) setError(messageOf(e))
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

  return { data, error, loading, refresh }
}

export default usePolling
