import { describe, expect, it } from 'vitest'
import { INITIAL_AUTO_SCROLL, NEAR_BOTTOM_PX, isAtBottom, reduceAutoScroll, restoreScrollTop, shouldFollow } from './autoScroll'
import type { AutoScrollState } from './autoScroll'

const bottom = { scrollTop: 1500, scrollHeight: 2000, clientHeight: 500 }
const farUp = { scrollTop: 200, scrollHeight: 2000, clientHeight: 500 }

describe('isAtBottom', () => {
  it('at, near and far from the bottom', () => {
    expect(NEAR_BOTTOM_PX).toBe(120)
    expect(isAtBottom(bottom)).toBe(true)
    expect(isAtBottom({ ...bottom, scrollTop: 1380 })).toBe(true)
    expect(isAtBottom({ ...bottom, scrollTop: 1379 })).toBe(false)
    expect(isAtBottom(farUp)).toBe(false)
    expect(isAtBottom(farUp, 2000)).toBe(true)
  })
})

describe('reduceAutoScroll', () => {
  it('keeps following at the bottom without a pill', () => {
    const s = reduceAutoScroll(INITIAL_AUTO_SCROLL, { type: 'content' })
    expect(s).toBe(INITIAL_AUTO_SCROLL)
    expect(shouldFollow(s)).toBe(true)
    expect(s.showJump).toBe(false)
  })

  it('holds position and shows the pill after scrolling up', () => {
    const up = reduceAutoScroll(INITIAL_AUTO_SCROLL, { type: 'scroll', metrics: farUp })
    expect(up).toEqual({ atBottom: false, showJump: false })
    const s = reduceAutoScroll(up, { type: 'content' })
    expect(shouldFollow(s)).toBe(false)
    expect(s.showJump).toBe(true)
    expect(reduceAutoScroll(s, { type: 'content' })).toBe(s)
    expect(reduceAutoScroll(s, { type: 'scroll', metrics: { ...farUp, scrollTop: 100 } })).toBe(s)
  })

  it('scrolling back to the bottom hides the pill', () => {
    const s: AutoScrollState = { atBottom: false, showJump: true }
    expect(reduceAutoScroll(s, { type: 'scroll', metrics: bottom })).toEqual({ atBottom: true, showJump: false })
  })

  it('jump resets', () => {
    const s: AutoScrollState = { atBottom: false, showJump: true }
    expect(reduceAutoScroll(s, { type: 'jump' })).toEqual(INITIAL_AUTO_SCROLL)
    expect(reduceAutoScroll(INITIAL_AUTO_SCROLL, { type: 'jump' })).toBe(INITIAL_AUTO_SCROLL)
  })

  it('restore takes the saved atBottom and hides the pill', () => {
    const s: AutoScrollState = { atBottom: true, showJump: true }
    expect(reduceAutoScroll(s, { type: 'restore', atBottom: false })).toEqual({ atBottom: false, showJump: false })
    expect(reduceAutoScroll(INITIAL_AUTO_SCROLL, { type: 'restore', atBottom: true })).toBe(INITIAL_AUTO_SCROLL)
  })
})

describe('restoreScrollTop', () => {
  const m = { scrollHeight: 2000, clientHeight: 500 }
  it('null gives the bottom', () => {
    expect(restoreScrollTop(null, m)).toBe(1500)
    expect(restoreScrollTop(null, { scrollHeight: 300, clientHeight: 500 })).toBe(0)
  })
  it('clamps saved values', () => {
    expect(restoreScrollTop(700, m)).toBe(700)
    expect(restoreScrollTop(9000, m)).toBe(1500)
    expect(restoreScrollTop(-40, m)).toBe(0)
    expect(restoreScrollTop(100, { scrollHeight: 300, clientHeight: 500 })).toBe(0)
  })
})
