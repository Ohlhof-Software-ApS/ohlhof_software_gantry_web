import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronUp, UserPlus } from 'lucide-react'
import type { VoiceState } from '../api/types'
import { VOICE_IDS } from '../api/types'
import { nudgeHint, nudgedVoices, voiceHighlight } from '../lib/nudge'
import { voiceMeta } from './TurnView'

/** The voices Frank can pick, in display order. */
export const VOICES = VOICE_IDS

/** Props of the voice selector. */
export type VoiceSelectorProps = {
  voices: VoiceState[]
  selected: string
  onSelect: (voiceId: string) => void
  onInvite: (voiceId: string) => void
  disabled?: boolean
}

function VoiceSelectorImpl({ voices, selected, onSelect, onInvite, disabled }: VoiceSelectorProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const rows = useMemo(
    () =>
      VOICES.map((id) => {
        const state = voices.find((v) => v.voiceId === id)
        const hl = state ? voiceHighlight(state) : null
        const available = state ? state.available !== false : true
        const hint = state ? (available ? (hl?.highlighted ? nudgeHint(state) : '') : hl?.hint || 'unavailable') : ''
        return { id, meta: voiceMeta(id), hl, available, hint }
      }),
    [voices],
  )
  const nudged = useMemo(() => nudgedVoices(voices), [voices])
  const invitable = useMemo(() => rows.filter((r) => r.hl?.invitable), [rows])
  const current = useMemo(() => voiceMeta(selected), [selected])
  const CurrentIcon = current.Icon
  const Chevron = open ? ChevronUp : ChevronDown
  const expanded = open && !disabled

  useEffect(() => {
    if (!expanded) return
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [expanded])

  return (
    <div ref={rootRef} className="relative flex min-w-0">
      <button
        type="button"
        aria-expanded={expanded}
        aria-haspopup="listbox"
        aria-label={`Answering voice: ${current.label}. Change voice`}
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className="inline-flex min-h-10 max-w-full min-w-0 items-center gap-2 rounded-control px-2 text-sm text-fg-muted hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control ${current.soft} ${current.text}`}>
          <CurrentIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="min-w-0 truncate">
          <span className="text-fg-subtle">Voice </span>
          <span className="font-medium text-fg">{current.label}</span>
        </span>
        {nudged.length > 0 && (
          <>
            <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            <span className="sr-only">({nudged.length} voices silent)</span>
          </>
        )}
        <Chevron className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="absolute bottom-full left-0 z-30 mb-1 flex w-72 max-w-[calc(100vw-1.5rem)] flex-col gap-1 rounded-card border border-border bg-surface p-1 shadow-xl">
          <div role="listbox" aria-label="Answering voice" className="flex flex-col gap-0.5">
            {rows.map(({ id, meta, hl, available, hint }) => {
              const active = id === selected
              const Icon = meta.Icon
              return (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={!available}
                  onClick={() => {
                    onSelect(id)
                    setOpen(false)
                  }}
                  className={`flex min-h-10 w-full min-w-0 items-center gap-2 rounded-control px-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                    active ? 'bg-surface-muted font-medium text-fg' : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${meta.text}`} strokeWidth={1.75} aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{meta.label}</span>
                    {hint && <span className="truncate text-xs font-normal text-fg-subtle">{hint}</span>}
                  </span>
                  {hl?.highlighted && <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
                  {active && <Check className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />}
                </button>
              )
            })}
          </div>
          {invitable.length > 0 && (
            <div className="flex flex-wrap gap-1 border-t border-border px-1 pt-1">
              {invitable.map(({ id, meta, hl }) => (
                <button
                  key={`invite-${id}`}
                  type="button"
                  title={hl?.hint}
                  onClick={() => {
                    onInvite(id)
                    setOpen(false)
                  }}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-3 text-xs font-medium text-warning hover:bg-warning/20"
                >
                  <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Invite {meta.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** One compact row showing the current voice; a tap opens a list of voices above it with nudge dots and invite chips. */
const VoiceSelector = memo(VoiceSelectorImpl)

export default VoiceSelector
