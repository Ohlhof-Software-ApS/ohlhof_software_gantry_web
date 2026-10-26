import { parseProvenance } from './provenance'
import type { ProvenanceKind, ProvenanceLabel, Segment } from './provenance'

/** Provenance labels of one answer grouped by kind: messages (verbatim, condensed) and documents (journal, artefact). */
export type ProvenanceGroups = { messages: ProvenanceLabel[]; documents: ProvenanceLabel[] }

const MARK = '\uE000'
const GLUE_RE = /(\w)\uE000+(?=\w)/g
const EMPTY_PARENS_RE = / ?\(\s*(?:\uE000\s*)+\)/g
const EMPTY_BRACKETS_RE = / ?\[\s*(?:\uE000\s*)+\]/g
const MARK_RE = /\uE000/g

const MESSAGE_KINDS: ReadonlySet<ProvenanceKind> = new Set<ProvenanceKind>(['verbatim', 'condensed'])

function isFenceLine(line: string): boolean {
  return line.trimStart().startsWith('```')
}

function hasBadge(segments: Segment[]): boolean {
  return segments.some((s) => s.type === 'badge')
}

function cleanLine(segments: Segment[]): string {
  const marked = segments.map((s) => (s.type === 'text' ? s.text : MARK)).join('')
  const lead = /^[ \t]*/.exec(marked)?.[0] ?? ''
  let rest = marked.slice(lead.length)
  rest = rest.replace(GLUE_RE, '$1 ')
  rest = rest.replace(EMPTY_PARENS_RE, '').replace(EMPTY_BRACKETS_RE, '')
  rest = rest.replace(MARK_RE, '')
  rest = rest.replace(/[ \t]+/g, ' ')
  rest = rest.replace(/ +([,.;:!?)])/g, '$1')
  rest = rest.replace(/\( +/g, '(')
  rest = rest.replace(/[ \t]+$/, '')
  if (rest === '') return ''
  return lead + rest
}

/** The prose without provenance labels: no glued words, no dangling punctuation or empty parens; fenced code and label-free lines stay unchanged. */
export function stripProvenanceLabels(text: string): string {
  if (!hasBadge(parseProvenance(text))) return text
  const lines = text.split('\n')
  let inFence = false
  const out = lines.map((line) => {
    if (isFenceLine(line)) {
      inFence = !inFence
      return line
    }
    if (inFence) return line
    const segments = parseProvenance(line)
    if (!hasBadge(segments)) return line
    return cleanLine(segments)
  })
  return out.join('\n')
}

/** The provenance labels of `text` outside fenced code, deduplicated by raw text, in citation order and grouped into messages and documents. */
export function groupProvenance(text: string): ProvenanceGroups {
  const groups: ProvenanceGroups = { messages: [], documents: [] }
  const seen = new Set<string>()
  let inFence = false
  for (const line of text.split('\n')) {
    if (isFenceLine(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    for (const seg of parseProvenance(line)) {
      if (seg.type !== 'badge') continue
      const key = seg.label.raw.replace(/\s+/g, ' ').trim()
      if (seen.has(key)) continue
      seen.add(key)
      if (MESSAGE_KINDS.has(seg.label.kind)) groups.messages.push(seg.label)
      else groups.documents.push(seg.label)
    }
  }
  return groups
}

/** A short count summary such as '12 messages, 3 documents'; zero kinds are omitted, '' when both are 0. */
export function provenanceCountsText(messages: number, documents: number): string {
  const parts: string[] = []
  if (messages > 0) parts.push(`${messages} ${messages === 1 ? 'message' : 'messages'}`)
  if (documents > 0) parts.push(`${documents} ${documents === 1 ? 'document' : 'documents'}`)
  return parts.join(', ')
}

/** True when the groups hold at least one label. */
export function hasProvenance(g: ProvenanceGroups): boolean {
  return g.messages.length > 0 || g.documents.length > 0
}
