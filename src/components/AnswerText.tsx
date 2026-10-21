import { Fragment, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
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

// A monospace code block with a language header and a copy button.
function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  async function copy() {
    try {
      if (typeof navigator === 'undefined') return
      const clipboard = navigator.clipboard
      if (!clipboard) return
      await clipboard.writeText(code)
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable or denied: nothing to do.
    }
  }

  const Icon = copied ? Check : Copy
  return (
    <div className="overflow-hidden rounded-control border border-border bg-surface-muted">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-0.5">
        <span className="font-mono text-[11px] text-fg-subtle">{lang ?? 'code'}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? 'Code copied' : 'Copy code'}
          title={copied ? 'Copied' : 'Copy'}
          className={`inline-flex min-h-8 items-center gap-1 rounded-control px-2 text-xs hover:bg-surface hover:text-fg ${
            copied ? 'text-success' : 'text-fg-muted'
          }`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed text-fg">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  )
}

/** Props of the answer text renderer. */
export type AnswerTextProps = { text: string }

/** Renders answer text with preserved line breaks, provenance badges and fenced code blocks with a copy button. */
export default function AnswerText({ text }: AnswerTextProps) {
  const segments = splitFences(text)
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      {segments.map((s, i) =>
        s.kind === 'code' ? (
          <CodeBlock key={i} code={s.text} lang={s.lang} />
        ) : (
          <div key={i} className="leading-relaxed whitespace-pre-wrap break-words">
            {renderTextSegment(s.text)}
          </div>
        ),
      )}
    </div>
  )
}
