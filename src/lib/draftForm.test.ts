import { describe, it, expect } from 'vitest'
import type { DraftResponse } from '../api/types'
import { draftFormFromResponse, hasDraftReasoning } from './draftForm'

function res(partial: Record<string, unknown>): DraftResponse {
  return { escalationId: 'run1.e1', ...partial } as unknown as DraftResponse
}

describe('draftFormFromResponse', () => {
  it('fills the text with answerText only and takes the option', () => {
    const form = draftFormFromResponse(
      res({ answerText: 'Proceed with A', reasoning: '## Why\nlong text', draft: 'Proceed with A', option: 'continue' }),
      'stop',
    )
    expect(form.text).toBe('Proceed with A')
    expect(form.option).toBe('continue')
    expect(form.text).not.toContain('Why')
    expect(hasDraftReasoning(form)).toBe(true)
  })

  it('prefers answerText over a differing draft', () => {
    const form = draftFormFromResponse(res({ answerText: 'Short answer', draft: 'Old long draft' }), '')
    expect(form.text).toBe('Short answer')
  })

  it('keeps the current option when the response has none', () => {
    expect(draftFormFromResponse(res({ answerText: 'a' }), 'rec').option).toBe('rec')
    expect(draftFormFromResponse(res({ answerText: 'a', option: null }), 'rec').option).toBe('rec')
    expect(draftFormFromResponse(res({ answerText: 'a', option: '' }), 'rec').option).toBe('rec')
  })

  it('takes the option only when it is one of the given ids', () => {
    expect(draftFormFromResponse(res({ answerText: 'a', option: 'other' }), 'rec', ['rec', 'stop']).option).toBe('rec')
    expect(draftFormFromResponse(res({ answerText: 'a', option: ' stop ' }), 'rec', ['rec', 'stop']).option).toBe('stop')
  })

  it('maps a legacy response with only draft', () => {
    const form = draftFormFromResponse(res({ draft: 'x' }), '')
    expect(form.text).toBe('x')
    expect(form.reasoning).toBe('')
    expect(hasDraftReasoning(form)).toBe(false)
  })

  it('never uses the reasoning as answer text', () => {
    expect(draftFormFromResponse(res({ reasoning: 'only reasoning' }), '').text).toBe('')
    expect(draftFormFromResponse(res({ answerText: '   ', reasoning: 'only reasoning' }), '').text).toBe('')
    expect(draftFormFromResponse(res({ answerText: 42, reasoning: 'only reasoning' }), '').text).toBe('')
  })

  it('passes the reasoning through trimmed', () => {
    const form = draftFormFromResponse(res({ answerText: 'a', reasoning: '  ## Why\nbecause  ' }), '')
    expect(form.reasoning).toBe('## Why\nbecause')
  })
})
