import { describe, it, expect } from 'vitest'
import { nudgedVoices, nudgeHint, voiceHighlight, isAnswerVoice, ANSWER_VOICES } from './nudge'
import type { NudgeVoice } from './nudge'

function voice(partial: Partial<NudgeVoice> = {}): NudgeVoice {
  return {
    voiceId: 'critic',
    turnsSinceLastSpoke: 12,
    everSpoke: true,
    nudge: true,
    available: true,
    reason: '',
    ...partial,
  }
}

describe('nudge highlighting', () => {
  it('offers the four answer voices', () => {
    expect([...ANSWER_VOICES]).toEqual(['lead', 'critic', 'ux', 'marketing'])
    expect(isAnswerVoice('ux')).toBe(true)
    expect(isAnswerVoice('condenser')).toBe(false)
  })

  it('highlights an available nudged voice with an invite', () => {
    const v = voice()
    const h = voiceHighlight(v)
    expect(h.highlighted).toBe(true)
    expect(h.invitable).toBe(true)
    expect(h.hint).toBe('critic has been silent for 12 turns')
    expect(nudgedVoices([v])).toEqual([v])
  })

  it('never invites an unavailable voice', () => {
    const v = voice({ available: false, reason: 'no route configured' })
    const h = voiceHighlight(v)
    expect(h.highlighted).toBe(false)
    expect(h.invitable).toBe(false)
    expect(h.hint.startsWith('unavailable')).toBe(true)
    expect(h.hint).toBe('unavailable: no route configured')
    expect(voiceHighlight(voice({ available: false })).hint).toBe('unavailable')
    expect(nudgedVoices([v])).toEqual([])
  })

  it('does not highlight a voice without nudge', () => {
    const h = voiceHighlight(voice({ nudge: false, turnsSinceLastSpoke: 2 }))
    expect(h.highlighted).toBe(false)
    expect(h.invitable).toBe(false)
  })

  it('never invites the condenser', () => {
    const h = voiceHighlight(voice({ voiceId: 'condenser' }))
    expect(h.invitable).toBe(false)
    expect(h.highlighted).toBe(false)
  })

  it('words both hint cases', () => {
    expect(nudgeHint(voice({ voiceId: 'ux', everSpoke: false }))).toBe('ux has not spoken yet')
    expect(nudgeHint(voice({ voiceId: 'lead', turnsSinceLastSpoke: 3 }))).toBe('lead has been silent for 3 turns')
  })

  it('keeps the input order', () => {
    const a = voice({ voiceId: 'marketing' })
    const b = voice({ voiceId: 'lead', nudge: false })
    const c = voice({ voiceId: 'ux' })
    const d = voice({ voiceId: 'critic' })
    expect(nudgedVoices([a, b, c, d]).map((v) => v.voiceId)).toEqual(['marketing', 'ux', 'critic'])
  })
})
