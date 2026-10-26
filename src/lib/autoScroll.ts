/** Distance from the bottom in pixels that still counts as at the bottom. */
export const NEAR_BOTTOM_PX = 120

/** The scroll measurements of a scroll container. */
export interface ScrollMetrics {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

/** True when the container is within `threshold` pixels of its bottom. */
export function isAtBottom(m: ScrollMetrics, threshold = NEAR_BOTTOM_PX): boolean {
  return m.scrollHeight - m.scrollTop - m.clientHeight <= threshold
}

/** Whether the conversation follows new content and whether the jump-to-latest pill shows. */
export interface AutoScrollState {
  atBottom: boolean
  showJump: boolean
}

/** The start state: at the bottom, no pill. */
export const INITIAL_AUTO_SCROLL: AutoScrollState = { atBottom: true, showJump: false }

/** Events of the follow-or-hold logic: a user scroll, new content, the pill tap and a per-room restore. */
export type AutoScrollEvent =
  | { type: 'scroll'; metrics: ScrollMetrics }
  | { type: 'content' }
  | { type: 'jump' }
  | { type: 'restore'; atBottom: boolean }

function make(state: AutoScrollState, atBottom: boolean, showJump: boolean): AutoScrollState {
  return state.atBottom === atBottom && state.showJump === showJump ? state : { atBottom, showJump }
}

/** Follows content only at the bottom; new content while scrolled up shows the pill; same reference when unchanged. */
export function reduceAutoScroll(state: AutoScrollState, event: AutoScrollEvent): AutoScrollState {
  switch (event.type) {
    case 'scroll': {
      const atBottom = isAtBottom(event.metrics)
      return make(state, atBottom, atBottom ? false : state.showJump)
    }
    case 'content':
      return state.atBottom ? state : make(state, false, true)
    case 'jump':
      return make(state, true, false)
    case 'restore':
      return make(state, event.atBottom, false)
  }
}

/** True when the component should scroll to the bottom on new content. */
export function shouldFollow(state: AutoScrollState): boolean {
  return state.atBottom
}

/** The scrollTop to restore: the bottom for null, else the saved value clamped to the scrollable range. */
export function restoreScrollTop(
  saved: number | null,
  m: Pick<ScrollMetrics, 'scrollHeight' | 'clientHeight'>,
): number {
  const max = Math.max(0, m.scrollHeight - m.clientHeight)
  if (saved === null || !Number.isFinite(saved)) return max
  return Math.min(max, Math.max(0, saved))
}
