import { describe, it, expect } from 'vitest'
import { PROVENANCE_BADGE_STYLES, badgeStyleFor } from './provenanceBadge'
import type { ProvenanceKind } from './provenance'

const KINDS: ProvenanceKind[] = ['verbatim', 'condensed', 'journal', 'artefact']

describe('provenance badge mapping', () => {
  it('maps the four kinds to distinct classes and icons', () => {
    const styles = KINDS.map((k) => badgeStyleFor(k))
    expect(new Set(styles.map((s) => s.className)).size).toBe(4)
    expect(new Set(styles.map((s) => s.icon)).size).toBe(4)
  })

  it('uses the own token and label per kind', () => {
    for (const k of KINDS) {
      const s = badgeStyleFor(k)
      expect(s.className).toContain(`prov-${k}`)
      expect(s.label).toBe(k)
      expect(s).toBe(PROVENANCE_BADGE_STYLES[k])
    }
  })

  it('falls back for unknown kinds', () => {
    const s = badgeStyleFor('mystery')
    expect(s.icon).toBe('tag')
    expect(s.label).toBe('mystery')
    for (const k of KINDS) {
      expect(s.className).not.toBe(PROVENANCE_BADGE_STYLES[k].className)
      expect(s.icon).not.toBe(PROVENANCE_BADGE_STYLES[k].icon)
    }
    expect(badgeStyleFor('').label).toBe('ref')
    expect(badgeStyleFor('toString').icon).toBe('tag')
  })
})
