import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { parseProvenance } from '../lib/provenance'
import ProvenanceBadge, { provenanceRefFromSegment } from './ProvenanceBadge'

/** One piece of answer text: plain text or a fenced code block. */
export type AnswerSegment = { kind: 'text' | 'code'; text: string; lang?: string }

/** Splits text into plain and fenced code segments; an unclosed fence turns the rest into code. */
export function splitFences(text: string): AnswerSegment[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: AnswerSegment[] = []
  let buf: string[] = []
  let inCode = false
  let lang: string | undefined

  const flushText = () => {
    const joined = buf.join('\n')
    if (joined !== '') out.push({ kind: 'text', text: joined })
    buf = []
  }
  const flushCode = () => {
    const seg: AnswerSegment = { kind: 'code', text: buf.join('\n') }
    if (lang) seg.lang = lang
    out.push(seg)
    buf = []
    lang = undefined
  }

  for (const line of lines) {
    if (!inCode) {
      if (line.trimStart().startsWith('```')) {
        flushText()
        inCode = true
        const word = line.trimStart().slice(3).trim().split(/\s+/)[0]
        lang = word ? word : undefined
        continue
      }
      buf.push(line)
    } else {
      if (line.trim() === '```') {
        flushCode()
        inCode = false
        continue
      }
      buf.push(line)
    }
  }
  if (inCode) flushCode()
  else flushText()
  return out
}

// Turns provenance labels such as [verbatim t143], [condensed t87], [journal 2026-10-19]
// and [artefact path:line] into clickable badges; everything else stays plain text.
function renderTextSegment(text: string): ReactNode {
  return parseProvenance(text).map((seg, i) => {
    if (seg.type === 'text') return <Fragment key={i}>{seg.text}</Fragment>
    const ref = provenanceRefFromSegment(seg)
    if (!ref) return <Fragment key={i}>{seg.label.raw}</Fragment>
    return <ProvenanceBadge key={i} refValue={ref} />
  })
}

/** Props of the answer text renderer. */
export type AnswerTextProps = { text: string }

/** Renders answer text as plain text with preserved line breaks, provenance badges and fenced code blocks. */
export default function AnswerText({ text }: AnswerTextProps) {
  const segments = splitFences(text)
  return (
    <div className="flex flex-col gap-2 text-sm">
      {segments.map((s, i) =>
        s.kind === 'code' ? (
          <div key={i} className="overflow-hidden rounded bg-neutral-900 text-neutral-100">
            {s.lang && <div className="border-b border-neutral-700 px-2 py-0.5 text-[10px] text-neutral-400">{s.lang}</div>}
            <pre className="overflow-x-auto p-2 text-xs">
              <code className="font-mono">{s.text}</code>
            </pre>
          </div>
        ) : (
          <div key={i} className="whitespace-pre-wrap break-words">
            {renderTextSegment(s.text)}
          </div>
        ),
      )}
    </div>
  )
}
