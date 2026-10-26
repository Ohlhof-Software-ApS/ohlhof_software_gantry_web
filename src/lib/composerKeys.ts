/** What a key press in the composer does: send, insert a line or nothing special. */
export type ComposerKeyAction = 'send' | 'newline' | 'none'

/** The parts of a keyboard event the composer key mapping reads. */
export interface ComposerKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  isComposing?: boolean
}

/** Maps a composer key press: Cmd/Ctrl+Enter sends everywhere, plain Enter adds a line, IME composition and other keys do nothing. */
export function composerKeyAction(input: ComposerKeyInput, isTouch: boolean): ComposerKeyAction {
  if (input.key !== 'Enter' || input.isComposing) return 'none'
  if (input.metaKey || input.ctrlKey) return 'send'
  return isTouch ? 'newline' : 'newline'
}

/** True for a touch-first device: a coarse pointer, or touch points without hover. */
export function isTouchDevice(env: { coarsePointer?: boolean; maxTouchPoints?: number; hover?: boolean }): boolean {
  if (env.coarsePointer === true) return true
  return (env.maxTouchPoints ?? 0) > 0 && env.hover === false
}
