import { describe, it, expect } from 'vitest'
import { parseLabel, parseProvenance, referenceFor } from './provenance'

describe('provenance parsing', () => {
  it('splits prose into text and badge segments in order', () => {
    const text =
      'We said [verbatim t143] and later [condensed t87]; the [journal 2026-10-19] notes it, see [artefact lib/a.dart:12].'
    const segs = parseProvenance(text)
    expect(segs).toEqual([
      { type: 'text', text: 'We said ' },
      { type: 'badge', label: { kind: 'verbatim', raw: '[verbatim t143]', turnId: 143 } },
      { type: 'text', text: ' and later ' },
      { type: 'badge', label: { kind: 'condensed', raw: '[condensed t87]', turnId: 87 } },
      { type: 'text', text: '; the ' },
      { type: 'badge', label: { kind: 'journal', raw: '[journal 2026-10-19]', day: '2026-10-19' } },
      { type: 'text', text: ' notes it, see ' },
      {
        type: 'badge',
        label: { kind: 'artefact', raw: '[artefact lib/a.dart:12]', path: 'lib/a.dart', fromLine: 12, toLine: 12 },
      },
      { type: 'text', text: '.' },
    ])
  })

  it('parses artefact line ranges and plain paths', () => {
    expect(parseLabel('[artefact src/x.ts:10-20]')).toEqual({
      kind: 'artefact',
      raw: '[artefact src/x.ts:10-20]',
      path: 'src/x.ts',
      fromLine: 10,
      toLine: 20,
    })
    expect(parseLabel('[artefact README.md]')).toEqual({ kind: 'artefact', raw: '[artefact README.md]', path: 'README.md' })
    expect(parseLabel('[artefact grep:foo]')).toEqual({ kind: 'artefact', raw: '[artefact grep:foo]', path: 'grep:foo' })
  })

  it('keeps unknown brackets as plain text', () => {
    const text = 'See [note] and [verbatim x] or [journal tomorrow].'
    expect(parseProvenance(text)).toEqual([{ type: 'text', text }])
    expect(parseProvenance('no labels here')).toEqual([{ type: 'text', text: 'no labels here' }])
    expect(parseProvenance('')).toEqual([])
    expect(parseLabel('[note]')).toBeNull()
    expect(parseLabel('[verbatim x]')).toBeNull()
  })

  it('maps labels to fetch references', () => {
    expect(referenceFor({ kind: 'verbatim', raw: '[verbatim t3]', turnId: 3 })).toEqual({ type: 'turn', turnId: 3 })
    expect(referenceFor({ kind: 'condensed', raw: '[condensed t9]', turnId: 9 })).toEqual({ type: 'turn', turnId: 9 })
    expect(referenceFor({ kind: 'journal', raw: '[journal 2026-10-19]', day: '2026-10-19' })).toEqual({
      type: 'search',
      query: '2026-10-19',
    })
    const art = parseLabel('[artefact lib/a.dart:12]')
    if (!art) throw new Error('expected label')
    expect(referenceFor(art)).toEqual({ type: 'search', query: 'lib/a.dart' })
  })
})
