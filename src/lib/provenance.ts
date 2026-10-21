/** The kinds of provenance labels the room voices emit. */
export type ProvenanceKind = 'verbatim' | 'condensed' | 'journal' | 'artefact'

/** One parsed provenance label; `raw` is the full bracket text. */
export type ProvenanceLabel = {
  kind: ProvenanceKind
  raw: string
  turnId?: number
  day?: string
  path?: string
  fromLine?: number
  toLine?: number
}

/** A piece of answer text: plain text or a provenance badge. */
export type Segment = { type: 'text'; text: string } | { type: 'badge'; label: ProvenanceLabel }

/** Where a badge click fetches its content: a turn by id or a search fallback. */
export type ProvenanceReference = { type: 'turn'; turnId: number } | { type: 'search'; query: string }

const TURN_RE = /^\[(verbatim|condensed) t(\d+)\]$/
const JOURNAL_RE = /^\[journal (\d{4}-\d{2}-\d{2})\]$/
const ARTEFACT_RE = /^\[artefact ([^\s\]]+)\]$/
const LINES_RE = /^(\d+)(?:-(\d+))?$/
const LABEL_SOURCE =
  '\\[(?:verbatim|condensed) t\\d+\\]|\\[journal \\d{4}-\\d{2}-\\d{2}\\]|\\[artefact [^\\s\\]]+\\]'

/** Parses exactly one bracket label; null for anything that is not a known provenance form. */
export function parseLabel(raw: string): ProvenanceLabel | null {
  const turn = TURN_RE.exec(raw)
  if (turn) {
    return { kind: turn[1] as 'verbatim' | 'condensed', raw, turnId: Number.parseInt(turn[2], 10) }
  }
  const journal = JOURNAL_RE.exec(raw)
  if (journal) return { kind: 'journal', raw, day: journal[1] }
  const artefact = ARTEFACT_RE.exec(raw)
  if (artefact) {
    const ref = artefact[1]
    const colon = ref.lastIndexOf(':')
    if (colon > 0) {
      const lines = LINES_RE.exec(ref.slice(colon + 1))
      if (lines) {
        const from = Number.parseInt(lines[1], 10)
        const to = lines[2] === undefined ? from : Number.parseInt(lines[2], 10)
        return { kind: 'artefact', raw, path: ref.slice(0, colon), fromLine: from, toLine: to }
      }
    }
    return { kind: 'artefact', raw, path: ref }
  }
  return null
}

/** Splits text into plain and badge segments in order; unknown brackets stay plain text. */
export function parseProvenance(text: string): Segment[] {
  const out: Segment[] = []
  const pushText = (t: string): void => {
    if (t === '') return
    const last = out[out.length - 1]
    if (last && last.type === 'text') last.text += t
    else out.push({ type: 'text', text: t })
  }
  const re = new RegExp(LABEL_SOURCE, 'g')
  let index = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const label = parseLabel(m[0])
    pushText(text.slice(index, m.index))
    if (label) out.push({ type: 'badge', label })
    else pushText(m[0])
    index = m.index + m[0].length
  }
  pushText(text.slice(index))
  return out
}

/** The fetch target of a badge: turns by id, journal and artefact via search (no direct route yet). */
export function referenceFor(label: ProvenanceLabel): ProvenanceReference {
  if ((label.kind === 'verbatim' || label.kind === 'condensed') && label.turnId !== undefined) {
    return { type: 'turn', turnId: label.turnId }
  }
  if (label.kind === 'journal') return { type: 'search', query: label.day ?? '' }
  return { type: 'search', query: label.path ?? '' }
}
