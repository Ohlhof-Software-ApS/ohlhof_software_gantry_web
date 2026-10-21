import type { VoiceState } from '../api/types'
import { VOICE_IDS } from '../api/types'
import { nudgeHint, nudgedVoices } from '../lib/nudge'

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

/** Picks the answering voice; nudged voices get an amber highlight and a one-click invite. */
export default function VoiceSelector({ voices, selected, onSelect, onInvite, disabled }: VoiceSelectorProps) {
  const nudged = new Set(nudgedVoices(voices))

  return (
    <div className="flex flex-wrap items-center gap-2">
      {VOICES.map((id) => {
        const state = voices.find((v) => v.voiceId === id)
        const available = state ? state.available !== false : true
        const isNudged = state ? nudged.has(state) : false
        const hint = state && isNudged ? nudgeHint(state) : ''
        const active = id === selected
        return (
          <div
            key={id}
            className={`flex items-center gap-1 rounded-full ${isNudged ? 'ring-2 ring-amber-400' : ''}`}
          >
            <button
              type="button"
              onClick={() => onSelect(id)}
              disabled={disabled || !available}
              title={!available ? state?.reason || 'unavailable' : hint || undefined}
              aria-pressed={active}
              className={`rounded-full px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                active ? 'bg-neutral-900 text-white' : isNudged ? 'bg-amber-50 text-amber-900 hover:bg-amber-100' : 'bg-neutral-200 text-neutral-800 hover:bg-neutral-300'
              }`}
            >
              {id}
            </button>
            {isNudged && (
              <button
                type="button"
                onClick={() => onInvite(id)}
                disabled={disabled}
                title={hint}
                className="mr-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-semibold text-amber-950 hover:bg-amber-500 disabled:opacity-50"
              >
                invite
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
