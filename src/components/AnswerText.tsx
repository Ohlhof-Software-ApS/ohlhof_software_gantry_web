import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import type { Components, Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Copy } from 'lucide-react'
import { EXTERNAL_LINK_PROPS, preCodeInfo } from '../lib/markdown'
import { stripProvenanceLabels } from '../lib/provenanceGroups'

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

// A markdown code block with a language header and a copy button; scrolls horizontally inside itself.
function CodeBlock({ children }: { children?: ReactNode }) {
  const { lang, text } = preCodeInfo(children)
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
      await clipboard.writeText(text)
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable or denied: nothing to do.
    }
  }

  const Icon = copied ? Check : Copy
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-control border border-border bg-surface-muted">
      <div className="flex items-center justify-between gap-2 border-b border-border pl-3">
        <span className="font-mono text-[11px] text-fg-subtle">{lang ?? 'code'}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Copy code"
          title={copied ? 'Copied' : 'Copy'}
          className={`inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-control px-2 text-xs hover:bg-surface hover:text-fg ${
            copied ? 'text-success' : 'text-fg-muted'
          }`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto overscroll-x-contain whitespace-pre rounded-control bg-surface-muted p-3 font-mono text-xs leading-relaxed text-fg [overflow-wrap:normal]">
        {children}
      </pre>
    </div>
  )
}

// Module-level so ReactMarkdown never receives a new plugin array per render.
const REMARK_PLUGINS: Options['remarkPlugins'] = [remarkGfm]

const MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      {...EXTERNAL_LINK_PROPS}
      className="text-accent underline underline-offset-2 [overflow-wrap:anywhere] hover:text-accent-hover"
    >
      {children}
    </a>
  ),
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  code: ({ className, children }) => (
    <code className={`rounded bg-surface-muted px-1 font-mono text-[0.85em] ${className ?? ''}`}>{children}</code>
  ),
  table: ({ children }) => (
    <div className="max-w-full overflow-x-auto overscroll-x-contain">
      <table className="border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-border px-2 py-1 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-border px-2 py-1 text-left align-top">{children}</td>,
  h1: ({ children }) => <h3 className="text-base font-semibold">{children}</h3>,
  h2: ({ children }) => <h3 className="text-base font-semibold">{children}</h3>,
  h3: ({ children }) => <h4 className="text-sm font-semibold">{children}</h4>,
  h4: ({ children }) => <h4 className="text-sm font-semibold">{children}</h4>,
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-border pl-3 text-fg-muted">{children}</blockquote>
  ),
}

/** Props of the answer text renderer. */
export type AnswerTextProps = { text: string }

function AnswerTextImpl({ text }: AnswerTextProps) {
  const cleaned = useMemo(() => stripProvenanceLabels(text), [text])
  return (
    <div className="min-w-0 max-w-full space-y-3 text-sm leading-relaxed break-words [overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} skipHtml components={MARKDOWN_COMPONENTS}>
        {cleaned}
      </ReactMarkdown>
    </div>
  )
}

/** Renders user and AI text as markdown (GFM, raw HTML skipped) with provenance labels stripped, copyable code blocks and self-scrolling tables. */
const AnswerText = memo(AnswerTextImpl)

export default AnswerText
