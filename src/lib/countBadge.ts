/** How a count badge renders: nothing, a count pill, a failure pill or an unknown pill. */
export type BadgeState = { kind: 'hidden' } | { kind: 'count'; text: string } | { kind: 'error' } | { kind: 'unknown' }

/** The badge of a count: a failure wins, a missing or invalid count is unknown, 0 hides, positive counts show (capped at `99+`). */
export function badgeState(count: number | null | undefined, failed = false): BadgeState {
  if (failed) return { kind: 'error' }
  if (count === null || count === undefined || typeof count !== 'number' || Number.isNaN(count) || count < 0) {
    return { kind: 'unknown' }
  }
  const n = Math.floor(count)
  if (n === 0) return { kind: 'hidden' }
  return { kind: 'count', text: n > 99 ? '99+' : String(n) }
}

/** The tooltip and aria label of a badge state; '' for a hidden badge. */
export function badgeTitle(state: BadgeState): string {
  switch (state.kind) {
    case 'error':
      return 'count failed to load'
    case 'unknown':
      return 'count unknown'
    case 'count':
      return `${state.text} open`
    case 'hidden':
      return ''
  }
}
