/** The voices Frank can pick to answer a prompt. */
export const ANSWER_VOICES = ['lead', 'critic', 'ux', 'marketing'] as const

/** One of the answer voices. */
export type AnswerVoice = (typeof ANSWER_VOICES)[number]

/** One entry of GET /room/voices; `nudge` is computed by the server and never recomputed here. */
export interface NudgeVoice {
  voiceId: string
  turnsSinceLastSpoke: number
  everSpoke: boolean
  nudge: boolean
  available: boolean
  reason: string
}

/** How the voice selector shows one voice. */
export interface VoiceHighlight {
  voiceId: string
  highlighted: boolean
  invitable: boolean
  hint: string
}

/** True when `id` is one of the answer voices. */
export function isAnswerVoice(id: string): id is AnswerVoice {
  return (ANSWER_VOICES as readonly string[]).includes(id)
}

/** The hint text of a voice: never spoke, or silent for N turns. */
export function nudgeHint(v: NudgeVoice): string {
  if (!v.everSpoke) return `${v.voiceId} has not spoken yet`
  return `${v.voiceId} has been silent for ${v.turnsSinceLastSpoke} turns`
}

/** The highlight of a voice: only available answer voices past the server nudge threshold are highlighted and invitable. */
export function voiceHighlight(v: NudgeVoice): VoiceHighlight {
  if (!v.available) {
    const reason = (v.reason ?? '').trim()
    return {
      voiceId: v.voiceId,
      highlighted: false,
      invitable: false,
      hint: reason ? `unavailable: ${reason}` : 'unavailable',
    }
  }
  const highlighted = v.nudge && isAnswerVoice(v.voiceId)
  return { voiceId: v.voiceId, highlighted, invitable: highlighted, hint: nudgeHint(v) }
}

/** The voices that get a one-click invite, in input order. */
export function nudgedVoices(voices: readonly NudgeVoice[]): NudgeVoice[] {
  return voices.filter((v) => voiceHighlight(v).invitable)
}
