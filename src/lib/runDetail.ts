/** The fallback shown for a missing build field. */
export const UNKNOWN_BUILD = 'unknown'

const NONE = '—'

/** The run detail fields the Status tab shows; absent server fields map to empty or null, never to stale data. */
export interface RunDetailView {
  runId: string
  status: string
  step: string | null
  wpIndex: number | null
  wpTitle: string | null
  logTail: string
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function nonBlank(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t === '' ? null : t
}

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function stepOf(raw: unknown): string | null {
  const s = nonBlank(raw)
  if (s !== null) return s
  const n = finite(raw)
  if (n !== null) return `step ${n}`
  if (isObject(raw)) {
    const type = nonBlank(raw.type)
    const index = finite(raw.index)
    if (type !== null) return index !== null ? `${type} (#${index})` : type
    if (index !== null) return `step ${index}`
  }
  return null
}

/** Maps a raw run detail payload tolerantly to the view fields; never throws. */
export function mapRunDetail(raw: unknown): RunDetailView {
  const empty: RunDetailView = { runId: '', status: '', step: null, wpIndex: null, wpTitle: null, logTail: '' }
  if (!isObject(raw)) return empty
  const summary = isObject(raw.summary) ? raw.summary : null
  const state = isObject(raw.state) ? raw.state : null
  const runId = nonBlank(raw.runId) ?? (summary ? nonBlank(summary.runId) : null) ?? ''
  const status = (summary ? nonBlank(summary.status) : null) ?? (state ? nonBlank(state.status) : null) ?? ''
  const wp = isObject(raw.wp) ? raw.wp : null
  return {
    runId,
    status,
    step: stepOf(raw.step),
    wpIndex: wp ? finite(wp.index) : null,
    wpTitle: wp ? nonBlank(wp.title) : null,
    logTail: typeof raw.logTail === 'string' ? raw.logTail : '',
  }
}

/** The work package label: `WP 3 · Title`, `WP 3`, the title alone, or '—' when unknown. */
export function wpLabel(v: RunDetailView): string {
  if (v.wpIndex !== null && v.wpTitle !== null) return `WP ${v.wpIndex} · ${v.wpTitle}`
  if (v.wpIndex !== null) return `WP ${v.wpIndex}`
  if (v.wpTitle !== null) return v.wpTitle
  return NONE
}

/** The build triple of the running Gantry binary. */
export interface BuildInfo {
  version: string
  commit: string
  buildTime: string
}

function firstOf(o: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = nonBlank(o[k])
    if (v !== null) return v
  }
  return UNKNOWN_BUILD
}

/** Maps a raw version payload to the build triple (aliases gitCommit, buildTimestamp, builtAt); missing fields become `UNKNOWN_BUILD`. */
export function mapVersion(raw: unknown): BuildInfo {
  if (!isObject(raw)) return { version: UNKNOWN_BUILD, commit: UNKNOWN_BUILD, buildTime: UNKNOWN_BUILD }
  return {
    version: firstOf(raw, ['version']),
    commit: firstOf(raw, ['commit', 'gitCommit']),
    buildTime: firstOf(raw, ['buildTime', 'buildTimestamp', 'builtAt']),
  }
}

/** One line of build info, e.g. `v1.2.3 · abc1234 · 2026-05-01T10:00Z`; commits longer than 12 chars are shortened. */
export function buildInfoText(b: BuildInfo): string {
  const version = /^\d/.test(b.version) ? `v${b.version}` : b.version
  const commit = b.commit.length > 12 ? b.commit.slice(0, 12) : b.commit
  return `${version} · ${commit} · ${b.buildTime}`
}
