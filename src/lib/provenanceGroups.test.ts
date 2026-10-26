import { describe, expect, it } from 'vitest'
import { groupProvenance, hasProvenance, provenanceCountsText, stripProvenanceLabels } from './provenanceGroups'

describe('stripProvenanceLabels', () => {
  it('removes a label before a comma without a dangling space', () => {
    expect(stripProvenanceLabels('see [verbatim t1], then')).toBe('see, then')
  })
  it('never glues words', () => {
    expect(stripProvenanceLabels('a[journal 2026-01-02]b')).toBe('a b')
  })
  it('removes parens left empty', () => {
    expect(stripProvenanceLabels('done ([artefact x.ts:3]).')).toBe('done.')
    expect(stripProvenanceLabels('done ( [verbatim t4] ) now')).toBe('done now')
  })
  it('removes several labels before final punctuation', () => {
    expect(stripProvenanceLabels('ok [condensed t2] [verbatim t3].')).toBe('ok.')
  })
  it('keeps newlines, headings and list items', () => {
    const input = '## Head [journal 2026-01-02]\n\n- item [verbatim t1]\n- other'
    expect(stripProvenanceLabels(input)).toBe('## Head\n\n- item\n- other')
  })
  it('turns label-only lines into empty lines', () => {
    expect(stripProvenanceLabels('a\n[verbatim t1] [journal 2026-01-02]\nb')).toBe('a\n\nb')
  })
  it('keeps task list boxes', () => {
    expect(stripProvenanceLabels('- [ ] do [verbatim t1]')).toBe('- [ ] do')
  })
  it('returns text without labels unchanged', () => {
    const input = 'a  b\n  - nested [foo bar]\nline with two spaces  '
    expect(stripProvenanceLabels(input)).toBe(input)
  })
  it('leaves fenced code untouched', () => {
    const input = '```ts\nx [verbatim t1]  y\n```\ntext [verbatim t2].'
    expect(stripProvenanceLabels(input)).toBe('```ts\nx [verbatim t1]  y\n```\ntext.')
  })
})

describe('groupProvenance', () => {
  const text =
    'a [verbatim t1] b [journal 2026-01-02] c [condensed t2] [artefact x.ts:3] again [verbatim t1] [foo bar]'

  it('groups messages and documents in citation order', () => {
    const g = groupProvenance(text)
    expect(g.messages.map((l) => l.raw)).toEqual(['[verbatim t1]', '[condensed t2]'])
    expect(g.documents.map((l) => l.raw)).toEqual(['[journal 2026-01-02]', '[artefact x.ts:3]'])
    expect(g.messages.map((l) => l.kind)).toEqual(['verbatim', 'condensed'])
    expect(g.documents.map((l) => l.kind)).toEqual(['journal', 'artefact'])
  })
  it('deduplicates the same label', () => {
    const g = groupProvenance('[verbatim t5] x [verbatim t5] y [verbatim t5]')
    expect(g.messages).toHaveLength(1)
    expect(g.documents).toHaveLength(0)
  })
  it('ignores labels inside fenced code', () => {
    const g = groupProvenance('```\n[verbatim t9]\n```\nsee [journal 2026-01-03]')
    expect(g.messages).toHaveLength(0)
    expect(g.documents.map((l) => l.raw)).toEqual(['[journal 2026-01-03]'])
  })
  it('reports presence', () => {
    expect(hasProvenance(groupProvenance(text))).toBe(true)
    expect(hasProvenance(groupProvenance('nothing here [foo]'))).toBe(false)
  })
})

describe('provenanceCountsText', () => {
  it('counts equal the grouped badges', () => {
    const g = groupProvenance('[verbatim t1] [condensed t2] [verbatim t1] [artefact a.ts] [journal 2026-01-02]')
    expect(provenanceCountsText(g.messages.length, g.documents.length)).toBe('2 messages, 2 documents')
  })
  it('uses singular and plural', () => {
    expect(provenanceCountsText(12, 3)).toBe('12 messages, 3 documents')
    expect(provenanceCountsText(1, 0)).toBe('1 message')
    expect(provenanceCountsText(0, 1)).toBe('1 document')
    expect(provenanceCountsText(1, 3)).toBe('1 message, 3 documents')
  })
  it('is empty when both are zero', () => {
    expect(provenanceCountsText(0, 0)).toBe('')
  })
})
