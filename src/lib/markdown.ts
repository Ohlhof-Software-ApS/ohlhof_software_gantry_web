/** Link attributes for every markdown link: new tab, no opener, no referrer. */
export const EXTERNAL_LINK_PROPS = { target: '_blank', rel: 'noopener noreferrer' } as const

const LANGUAGE_RE = /(?:^|\s)language-(\S+)/i

/** The lower-cased language of a `language-xxx` token in a class string; undefined for non-strings, empty strings or no match. */
export function detectCodeLanguage(className: unknown): string | undefined {
  if (typeof className !== 'string' || className === '') return undefined
  const m = LANGUAGE_RE.exec(className)
  return m ? m[1].toLowerCase() : undefined
}

function propsOf(node: unknown): Record<string, unknown> | null {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return null
  const props = (node as { props?: unknown }).props
  if (typeof props !== 'object' || props === null) return null
  return props as Record<string, unknown>
}

/** Plain text of a React-like children tree: strings and numbers as text, arrays concatenated, `props.children` followed; never throws. */
export function extractText(node: unknown): string {
  try {
    if (node === null || node === undefined || typeof node === 'boolean') return ''
    if (typeof node === 'string') return node
    if (typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map((n) => extractText(n)).join('')
    const props = propsOf(node)
    if (props && 'children' in props) return extractText(props.children)
    return ''
  } catch {
    return ''
  }
}

/** Language and copy text of a markdown `pre` block: the first element child gives `lang` and its text minus one trailing newline. */
export function preCodeInfo(children: unknown): { lang?: string; text: string } {
  const list = Array.isArray(children) ? children : [children]
  for (const child of list) {
    const props = propsOf(child)
    if (!props) continue
    const raw = extractText(props.children)
    const text = raw.endsWith('\n') ? raw.slice(0, -1) : raw
    const lang = detectCodeLanguage(props.className)
    return lang === undefined ? { text } : { lang, text }
  }
  return { text: extractText(children) }
}
