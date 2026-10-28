import { memo, useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent, KeyboardEvent } from 'react'
import { ImagePlus, Send, Square } from 'lucide-react'
import { MAX_IMAGES_PER_TURN } from '../api/client'
import { composerKeyAction } from '../lib/composerKeys'
import { createRoomDraftCommitter } from '../lib/draftCommit'

const MAX_TEXTAREA_PX = 192

/** The imperative handle ChatPanel uses: commit the current text now and get it back. */
export type ComposerApi = { commitNow: () => string }

/** Props of the composer row: room, committed draft, commit and send callbacks, attach and stop controls. */
export type ComposerProps = {
  roomId: string
  committedDraft: string
  setDraft: (roomId: string, text: string) => void
  onSend: (text: string) => void
  onStop: () => void
  streaming: boolean
  isTouch: boolean
  selectedLabel: string
  attachFull: boolean
  onFilesPicked: (e: ChangeEvent<HTMLInputElement>) => void
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void
  apiRef: { current: ComposerApi | null }
}

function ComposerImpl({
  roomId,
  committedDraft,
  setDraft,
  onSend,
  onStop,
  streaming,
  isTouch,
  selectedLabel,
  attachFull,
  onFilesPicked,
  onPaste,
  apiRef,
}: ComposerProps) {
  const [text, setText] = useState(committedDraft)
  const setDraftRef = useRef(setDraft)
  setDraftRef.current = setDraft
  // One room-bound committer per composer instance: every commit names the room the text was typed in.
  const [committer] = useState(() =>
    createRoomDraftCommitter({
      roomId,
      initial: committedDraft,
      commit: (rid, value) => setDraftRef.current(rid, value),
    }),
  )
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Commits the current text to the bound room when it differs from the last commit; returns the current text.
  const commitNow = useCallback((): string => committer.flush('send'), [committer])

  useEffect(() => {
    const api: ComposerApi = { commitNow }
    apiRef.current = api
    return () => {
      if (apiRef.current === api) apiRef.current = null
    }
  }, [apiRef, commitNow])

  // Unmount (room switch via key, or the chat view leaving): commit to the room bound to this composer.
  useEffect(
    () => () => {
      committer.flush('roomSwitch')
    },
    [committer],
  )

  // Page hidden or unloading: commit text typed in the last idle window so a reload restores it.
  useEffect(() => {
    const onPageHide = () => {
      committer.flush('blur')
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') committer.flush('blur')
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [committer])

  // Room switch while mounted: pending text goes to the previous room, then the new room's draft is shown.
  useEffect(() => {
    if (committer.roomId === roomId) return
    committer.switchRoom(roomId, committedDraft)
    setText(committedDraft)
  }, [committer, roomId, committedDraft])

  // Adopts external draft changes (send clear, failure restore) unless the local text has uncommitted typing; ignores echoes of own commits.
  useEffect(() => {
    if (committer.roomId !== roomId) return
    const next = committer.resync(committedDraft)
    if (next !== null) setText(next)
  }, [committer, roomId, committedDraft])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`
  }, [text])

  function onChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value
    setText(value)
    committer.change(value)
  }

  function send() {
    const current = committer.flush('send')
    onSend(current)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const action = composerKeyAction(
      {
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        isComposing: e.nativeEvent.isComposing,
      },
      isTouch,
    )
    if (action === 'send') {
      e.preventDefault()
      send()
    }
  }

  return (
    <div className="flex min-w-0 items-end gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        onChange={onFilesPicked}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={streaming || attachFull}
        aria-label="Attach images"
        title={attachFull ? `At most ${MAX_IMAGES_PER_TURN} images per turn` : 'Attach images (PNG, JPEG, WebP, max 5 MB)'}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-border bg-surface text-fg-muted hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={onChange}
        onBlur={() => void committer.flush('blur')}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        rows={1}
        enterKeyHint="enter"
        aria-label={`Message to ${selectedLabel}`}
        placeholder={isTouch ? `Ask ${selectedLabel}…` : `Ask ${selectedLabel}… (⌘/Ctrl+Enter to send)`}
        className="min-h-10 min-w-0 flex-1 resize-none rounded-control border border-border bg-bg px-3 py-2 text-base text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
      />
      {streaming ? (
        <button
          type="button"
          onClick={onStop}
          aria-label="Stop"
          className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted"
        >
          <Square className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="hidden sm:inline">Stop</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={send}
          disabled={!text.trim()}
          aria-label="Send"
          title={isTouch ? 'Send' : 'Send (⌘/Ctrl+Enter)'}
          className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-control bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="hidden sm:inline">Send</span>
        </button>
      )}
    </div>
  )
}

/** The composer row: holds the in-progress text locally and commits it to the room draft on idle, blur, room switch, unmount and send. */
const Composer = memo(ComposerImpl)

export default Composer
