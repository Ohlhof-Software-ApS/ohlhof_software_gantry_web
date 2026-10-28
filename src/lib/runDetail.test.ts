import { describe, expect, it } from 'vitest'
import { UNKNOWN_BUILD, buildInfoText, mapRunDetail, mapVersion, wpLabel } from './runDetail'

describe('mapRunDetail', () => {
  it('maps a running run with step, work package and log tail', () => {
    const v = mapRunDetail({
      runId: 'r1',
      summary: { runId: 'r1', status: 'running' },
      step: 'implement',
      wp: { index: 3, title: 'Web Status tab' },
      logTail: 'line1\nline2',
    })
    expect(v.runId).toBe('r1')
    expect(v.status).toBe('running')
    expect(v.step).toBe('implement')
    expect(v.wpIndex).toBe(3)
    expect(v.wpTitle).toBe('Web Status tab')
    expect(v.logTail).toBe('line1\nline2')
    expect(wpLabel(v)).toBe('WP 3 · Web Status tab')
  })

  it('treats missing fields as unknown', () => {
    const v = mapRunDetail({ summary: { runId: 'r2', status: 'queued' } })
    expect(v.runId).toBe('r2')
    expect(v.step).toBeNull()
    expect(v.wpIndex).toBeNull()
    expect(v.wpTitle).toBeNull()
    expect(v.logTail).toBe('')
    expect(wpLabel(v)).toBe('—')
  })

  it('falls back to the state status', () => {
    expect(mapRunDetail({ state: { status: 'failed' } }).status).toBe('failed')
  })

  it('does not throw for non-objects', () => {
    for (const raw of [null, 'text', [1, 2], undefined, 7]) {
      const v = mapRunDetail(raw)
      expect(v).toEqual({ runId: '', status: '', step: null, wpIndex: null, wpTitle: null, logTail: '' })
    }
  })

  it('maps numeric and object steps', () => {
    expect(mapRunDetail({ step: 4 }).step).toBe('step 4')
    expect(mapRunDetail({ step: { index: 2, type: 'gate' } }).step).toBe('gate (#2)')
    expect(mapRunDetail({ step: { type: 'review' } }).step).toBe('review')
    expect(mapRunDetail({ step: { index: 5 } }).step).toBe('step 5')
    expect(mapRunDetail({ step: '   ' }).step).toBeNull()
    expect(mapRunDetail({ step: Number.NaN }).step).toBeNull()
  })

  it('tolerates a bad wp index or a blank title', () => {
    const a = mapRunDetail({ wp: { index: '3', title: 'Title' } })
    expect(a.wpIndex).toBeNull()
    expect(a.wpTitle).toBe('Title')
    expect(wpLabel(a)).toBe('Title')
    const b = mapRunDetail({ wp: { index: 2, title: '  ' } })
    expect(b.wpIndex).toBe(2)
    expect(b.wpTitle).toBeNull()
    expect(wpLabel(b)).toBe('WP 2')
    const c = mapRunDetail({ wp: null })
    expect(c.wpIndex).toBeNull()
    expect(c.wpTitle).toBeNull()
  })
})

describe('mapVersion', () => {
  it('returns the three fields trimmed', () => {
    expect(mapVersion({ version: ' 1.2.3 ', commit: ' abc ', buildTime: ' 2026-05-01T10:00Z ' })).toEqual({
      version: '1.2.3',
      commit: 'abc',
      buildTime: '2026-05-01T10:00Z',
    })
  })

  it('maps the aliases', () => {
    const b = mapVersion({ version: 'dev', gitCommit: 'deadbeef', buildTimestamp: 'now' })
    expect(b.commit).toBe('deadbeef')
    expect(b.buildTime).toBe('now')
    expect(mapVersion({ builtAt: 'later' }).buildTime).toBe('later')
  })

  it('falls back to unknown', () => {
    const all = { version: UNKNOWN_BUILD, commit: UNKNOWN_BUILD, buildTime: UNKNOWN_BUILD }
    expect(mapVersion({})).toEqual(all)
    expect(mapVersion(null)).toEqual(all)
    expect(mapVersion({ version: ' ', commit: '', buildTime: '  ' })).toEqual(all)
  })
})

describe('buildInfoText', () => {
  it('shortens a long commit', () => {
    const text = buildInfoText({ version: '1.2.3', commit: '0123456789abcdef0123', buildTime: '2026-05-01T10:00Z' })
    expect(text).toBe('v1.2.3 · 0123456789ab · 2026-05-01T10:00Z')
  })

  it('keeps a short commit and a non-numeric version', () => {
    expect(buildInfoText({ version: 'dev', commit: 'abc1234', buildTime: 'unstamped' })).toBe(
      'dev · abc1234 · unstamped',
    )
  })
})
