import { UserPlus } from 'lucide-react'
import type { VoiceState } from '../api/types'
import { VOICE_IDS } from '../api/types'
import { voiceHighlight } from '../lib/nudge'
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

/** Segmented control picking the answering voice; voices past the server nudge threshold get a dot and a one-click invite chip. */
export default function VoiceSelector({ voices, selected, onSelect, onInvite, disabled }: VoiceSelectorProps) {
  const rows = VOICES.map((id) => {
    const state = voices.find((v) => v.voiceId === id)
    const hl = state ? voiceHighlight(state) : null
    const available = state ? state.available !== false : true
    return { id, meta: voiceMeta(id), hl, available }
  })
  const invitable = rows.filter((r) => r.hl?.invitable)

  return (
    <div className="flex min-w-0 items-center gap-2 overflow-x-auto pb-0.5">
      <div
        role="radiogroup"
        aria-label="Answering voice"
        className="inline-flex shrink-0 gap-0.5 rounded-control border border-border bg-surface-muted p-0.5"
      >
        {rows.map(({ id, meta, hl, available }) => {
          const active = id === selected
          const highlighted = hl?.highlighted ?? false
          const Icon = meta.Icon
          const title = !available ? hl?.hint || 'unavailable' : highlighted ? hl?.hint : undefined
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelect(id)}
              disabled={disabled || !available}
              title={title}
              className={`relative inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-control px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? 'bg-surface font-medium text-fg shadow-sm ring-1 ring-border'
                  : 'text-fg-muted hover:bg-surface/60 hover:text-fg'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? meta.text : ''}`} strokeWidth={1.75} aria-hidden="true" />
              {meta.label}
              {highlighted && (
                <>
                  <span
                    className="absolute top-1 right-1 h-2 w-2 rounded-full bg-warning ring-2 ring-surface-muted"
                    aria-hidden="true"
                  />
                  <span className="sr-only">({hl?.hint})</span>
                </>
              )}
            </button>
          )
        })}
      </div>
      {invitable.map(({ id, meta, hl }) => (
        <button
          key={`invite-${id}`}
          type="button"
          onClick={() => onInvite(id)}
          disabled={disabled}
          title={hl?.hint}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2.5 text-xs font-medium text-warning hover:bg-warning/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Invite {meta.label}
        </button>
      ))}
    </div>
  )
}
