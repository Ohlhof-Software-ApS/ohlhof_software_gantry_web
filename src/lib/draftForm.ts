import type { DraftResponse } from '../api/types'

/** The answer form filled from a lead draft: answer text, selected option and the reasoning (display hint only). */
export interface DraftForm {
  text: string
  option: string
  reasoning: string
}

function stringOf(v: unknown): string | null {
  return typeof v === 'string' ? v : null
}

/** Maps a draft response to the answer form: text from answerText (legacy draft as fallback, never the reasoning), option from the response when valid, else `currentOption`; never throws. */
export function draftFormFromResponse(
  res: DraftResponse,
  currentOption: string,
  optionIds?: readonly string[],
): DraftForm {
  const raw = (res ?? {}) as unknown as Record<string, unknown>

  let text = ''
  const answerText = stringOf(raw.answerText)
  const draft = stringOf(raw.draft)
  if (answerText !== null && answerText.trim() !== '') text = answerText.trim()
  else if (draft !== null) text = draft.trim()

  let option = currentOption
  const rawOption = stringOf(raw.option)
  const trimmedOption = rawOption === null ? '' : rawOption.trim()
  if (trimmedOption !== '' && (!optionIds || optionIds.length === 0 || optionIds.includes(trimmedOption))) {
    option = trimmedOption
  }

  const rawReasoning = stringOf(raw.reasoning)
  const reasoning = rawReasoning === null ? '' : rawReasoning.trim()

  return { text, option, reasoning }
}

/** True when the draft came with a non-empty reasoning (stored as a lead turn by the server). */
export function hasDraftReasoning(form: DraftForm): boolean {
  return form.reasoning !== ''
}
