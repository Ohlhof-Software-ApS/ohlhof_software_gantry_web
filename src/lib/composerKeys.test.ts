import { describe, expect, it } from 'vitest'
import { composerKeyAction, isTouchDevice } from './composerKeys'
import type { ComposerKeyInput } from './composerKeys'

function key(partial: Partial<ComposerKeyInput> = {}): ComposerKeyInput {
  return { key: 'Enter', metaKey: false, ctrlKey: false, shiftKey: false, ...partial }
}

describe('composerKeyAction', () => {
  it('desktop: Cmd+Enter and Ctrl+Enter send', () => {
    expect(composerKeyAction(key({ metaKey: true }), false)).toBe('send')
    expect(composerKeyAction(key({ ctrlKey: true }), false)).toBe('send')
  })

  it('desktop: Enter and Shift+Enter add a line', () => {
    expect(composerKeyAction(key(), false)).toBe('newline')
    expect(composerKeyAction(key({ shiftKey: true }), false)).toBe('newline')
  })

  it('touch: Enter adds a line, a hardware Cmd+Enter still sends', () => {
    expect(composerKeyAction(key(), true)).toBe('newline')
    expect(composerKeyAction(key({ shiftKey: true }), true)).toBe('newline')
    expect(composerKeyAction(key({ metaKey: true }), true)).toBe('send')
  })

  it('IME composing and other keys do nothing', () => {
    expect(composerKeyAction(key({ metaKey: true, isComposing: true }), false)).toBe('none')
    expect(composerKeyAction(key({ isComposing: true }), true)).toBe('none')
    expect(composerKeyAction(key({ key: 'a', metaKey: true }), false)).toBe('none')
    expect(composerKeyAction(key({ key: 'Escape' }), true)).toBe('none')
  })
})

describe('isTouchDevice', () => {
  it('detects touch devices', () => {
    expect(isTouchDevice({ coarsePointer: true })).toBe(true)
    expect(isTouchDevice({ maxTouchPoints: 5, hover: false })).toBe(true)
    expect(isTouchDevice({ coarsePointer: true, hover: true, maxTouchPoints: 0 })).toBe(true)
  })

  it('treats mouse devices and touch laptops with hover as desktop', () => {
    expect(isTouchDevice({})).toBe(false)
    expect(isTouchDevice({ coarsePointer: false, maxTouchPoints: 0, hover: true })).toBe(false)
    expect(isTouchDevice({ maxTouchPoints: 10, hover: true })).toBe(false)
    expect(isTouchDevice({ maxTouchPoints: 10 })).toBe(false)
  })
})
