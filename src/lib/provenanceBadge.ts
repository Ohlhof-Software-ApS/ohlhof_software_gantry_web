import type { ProvenanceKind } from './provenance'

/** Icon names of provenance badges; the component maps them to lucide-react icons. */
export type BadgeIcon = 'quote' | 'layers' | 'notebook' | 'file-code' | 'tag'

/** How one provenance badge looks: label, token-based classes and icon name. */
export interface BadgeStyle {
  label: string
  className: string
  icon: BadgeIcon
}

/** Badge style per provenance kind, built from the `prov-*` design tokens. */
export const PROVENANCE_BADGE_STYLES: Record<ProvenanceKind, BadgeStyle> = {
  verbatim: {
    label: 'verbatim',
    icon: 'quote',
    className: 'border border-prov-verbatim/30 bg-prov-verbatim/10 text-prov-verbatim rounded-badge',
  },
  condensed: {
    label: 'condensed',
    icon: 'layers',
    className: 'border border-prov-condensed/30 bg-prov-condensed/10 text-prov-condensed rounded-badge',
  },
  journal: {
    label: 'journal',
    icon: 'notebook',
    className: 'border border-prov-journal/30 bg-prov-journal/10 text-prov-journal rounded-badge',
  },
  artefact: {
    label: 'artefact',
    icon: 'file-code',
    className: 'border border-prov-artefact/30 bg-prov-artefact/10 text-prov-artefact rounded-badge',
  },
}

const FALLBACK_CLASS = 'border border-border bg-voice-other/10 text-fg-muted rounded-badge'

function isKnownKind(kind: string): kind is ProvenanceKind {
  return Object.prototype.hasOwnProperty.call(PROVENANCE_BADGE_STYLES, kind)
}

/** The badge style of a kind; unknown kinds get a neutral fallback with the `tag` icon. */
export function badgeStyleFor(kind: string): BadgeStyle {
  if (isKnownKind(kind)) return PROVENANCE_BADGE_STYLES[kind]
  const label = kind && kind.trim() !== '' ? kind : 'ref'
  return { label, icon: 'tag', className: FALLBACK_CLASS }
}
