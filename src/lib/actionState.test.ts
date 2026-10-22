import { afterEach, describe, it, expect, vi } from 'vitest'
import { approveAction } from '../api/client'
import {
  allowedButtons,
  approveCallFor,
  commandLineOf,
  diffLineClass,
  displayState,
  isDangerous,
  isTerminal,
  showsOutput,
  statusText,
  workingDirOf,
  writeTargetOf,
} from './actionState'
import type { ActionDisplayState, ActionLike } from './actionState'

function make(partial: Partial<ActionLike> = {}): ActionLike {
  return { status: 'proposed', exitCode: null, error: '', outputTail: '', ...partial }
}

const ALL: ActionDisplayState[] = ['proposed', 'approved', 'executed', 'failed', 'rejected', 'unknown']

describe('action buttons', () => {
  it('offers approve and reject only for proposed', () => {
    expect(allowedButtons(make())).toEqual(['approve', 'reject'])
  })

  it('offers nothing while a request is pending', () => {
    expect(allowedButtons(make(), true)).toEqual([])
  })

  it('offers nothing for other states', () => {
    for (const status of ['approved', 'executed', 'failed', 'rejected', 'weird']) {
      expect(allowedButtons(make({ status }))).toEqual([])
    }
  })

  it('offers confirm instead of approve for a dangerous proposed command', () => {
    const top = make({ kind: 'command', dangerous: true, params: { command: 'git push' } })
    expect(allowedButtons(top)).toEqual(['confirm', 'reject'])
    const inParams = make({ kind: 'command', params: { command: 'git push', dangerous: true } })
    expect(allowedButtons(inParams)).toEqual(['confirm', 'reject'])
    expect(allowedButtons(top, true)).toEqual([])
    expect(allowedButtons(inParams, true)).toEqual([])
    expect(isDangerous(make({ params: { dangerous: 'true' } }))).toBe(true)
    expect(isDangerous(make({ params: { dangerous: '1' } }))).toBe(true)
    expect(isDangerous(make({ params: { dangerous: false } }))).toBe(false)
  })

  it('offers approve and reject for a non-dangerous write_file', () => {
    const a = make({ kind: 'write_file', params: { path: '/c/tmp/a.txt', content: 'x', diff: '', newFile: true } })
    expect(allowedButtons(a)).toEqual(['approve', 'reject'])
  })
})

describe('approve body routing', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('a dangerous command offers only confirm and yields the confirm body', () => {
    const a = make({ kind: 'command', dangerous: true, params: { command: 'git push', cwd: '/srv' } })
    expect(allowedButtons(a)).not.toContain('approve')
    expect(allowedButtons(a)).toContain('confirm')
    expect(approveCallFor(a, 'confirm')).toEqual({ confirm: true })
    const inParams = make({ kind: 'command', params: { command: 'sudo ls', dangerous: '1' } })
    expect(approveCallFor(inParams, 'confirm')).toEqual({ confirm: true })
  })

  it('a non-dangerous command and a write_file yield no body', () => {
    const cmd = make({ kind: 'command', params: { command: 'echo hi', cwd: '/srv' } })
    expect(approveCallFor(cmd, 'approve')).toBeUndefined()
    expect(approveCallFor(cmd, 'confirm')).toBeUndefined()
    const write = make({ kind: 'write_file', params: { path: '/c/tmp/a.txt', content: 'x', newFile: true } })
    expect(approveCallFor(write, 'approve')).toBeUndefined()
    expect(approveCallFor(write, 'confirm')).toBeUndefined()
  })

  it('yields no body for reject or a non-proposed dangerous action', () => {
    const a = make({ kind: 'command', dangerous: true, params: { command: 'git push' } })
    expect(approveCallFor(a, 'reject')).toBeUndefined()
    expect(approveCallFor({ ...a, status: 'executed', exitCode: 0 }, 'confirm')).toBeUndefined()
  })

  it('posts the confirm body only for the confirm button on a dangerous command', async () => {
    const fn = vi.fn(async () => new Response(JSON.stringify({ action: { id: 1 } }), { status: 200 }))
    vi.stubGlobal('fetch', fn)
    const dangerous = make({ kind: 'command', dangerous: true, params: { command: 'git push' } })
    const plain = make({ kind: 'command', params: { command: 'echo hi' } })
    await approveAction(7, approveCallFor(dangerous, 'confirm'))
    await approveAction(8, approveCallFor(plain, 'approve'))
    const calls = fn.mock.calls as unknown as [string, RequestInit][]
    expect(calls[0][0]).toBe('/room/actions/7/approve')
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ confirm: true })
    expect(calls[1][0]).toBe('/room/actions/8/approve')
    expect(calls[1][1].body).toBeUndefined()
  })
})

describe('new action helpers', () => {
  it('reads command line and working directory of command actions only', () => {
    const c = make({ kind: 'command', params: { command: 'echo hi', cwd: '/srv/projects' } })
    expect(commandLineOf(c)).toBe('echo hi')
    expect(workingDirOf(c)).toBe('/srv/projects')
    const other = make({ kind: 'validate', params: { runFile: 'x.run.yaml', command: 'x', cwd: '/y' } })
    expect(commandLineOf(other)).toBeNull()
    expect(workingDirOf(other)).toBeNull()
  })

  it('reads the write target of write_file actions', () => {
    const existing = make({ kind: 'write_file', params: { path: '/c/tmp/x.txt', diff: '-old\n+new', newFile: false } })
    expect(writeTargetOf(existing)).toEqual({ path: '/c/tmp/x.txt', newFile: false, diff: '-old\n+new' })
    const created = make({ kind: 'write_file', params: { path: '/c/tmp/n.txt', newFile: true } })
    expect(writeTargetOf(created)).toEqual({ path: '/c/tmp/n.txt', newFile: true, diff: '' })
    const topLevel = make({ kind: 'write_file', params: { path: '/c/tmp/t.txt' }, newFile: true, diff: '+a' })
    expect(writeTargetOf(topLevel)).toEqual({ path: '/c/tmp/t.txt', newFile: true, diff: '+a' })
    expect(writeTargetOf(make({ kind: 'command', params: { command: 'ls' } }))).toBeNull()
  })

  it('classifies diff lines', () => {
    const lines = ['--- a/x.txt', '+++ b/x.txt', '@@ -1,2 +1,2 @@', '-old', '+new', ' same']
    expect(lines.map(diffLineClass)).toEqual(['hunk', 'hunk', 'hunk', 'del', 'add', 'ctx'])
  })

  it('shows a failed command with its exit code', () => {
    const a = make({ kind: 'command', status: 'failed', exitCode: 2, error: 'exit 2' })
    expect(displayState(a)).toBe('failed')
    expect(statusText(a)).toBe('failed (exit 2)')
  })
})

describe('result mapping', () => {
  it('maps executed with exit 0 to executed', () => {
    expect(displayState(make({ status: 'executed', exitCode: 0 }))).toBe('executed')
    expect(statusText(make({ status: 'executed', exitCode: 0 }))).toBe('executed')
  })

  it('shows a non-zero exit as failed', () => {
    const a = make({ status: 'executed', exitCode: 2 })
    expect(displayState(a)).toBe('failed')
    expect(statusText(a)).toBe('failed (exit 2)')
  })

  it('shows an error as failed', () => {
    const a = make({ status: 'executed', exitCode: null, error: 'boom' })
    expect(displayState(a)).toBe('failed')
    expect(statusText(a)).toBe('failed: boom')
    expect(displayState(make({ status: 'approved', error: 'x' }))).toBe('failed')
    expect(displayState(make({ status: 'approved', error: null }))).toBe('approved')
  })

  it('accepts a server failed status', () => {
    expect(displayState(make({ status: 'failed' }))).toBe('failed')
  })

  it('maps rejected and unknown', () => {
    expect(displayState(make({ status: 'rejected' }))).toBe('rejected')
    expect(displayState(make({ status: 'weird' }))).toBe('unknown')
  })

  it('maps executed without exit code to executed', () => {
    expect(displayState(make({ status: 'executed', exitCode: null }))).toBe('executed')
  })
})

describe('terminal states', () => {
  it('marks executed, failed and rejected as terminal', () => {
    expect(isTerminal('executed')).toBe(true)
    expect(isTerminal('failed')).toBe(true)
    expect(isTerminal('rejected')).toBe(true)
    expect(isTerminal('proposed')).toBe(false)
    expect(isTerminal('approved')).toBe(false)
    expect(isTerminal('unknown')).toBe(false)
  })

  it('offers no buttons in terminal states', () => {
    const samples = [
      make({ status: 'executed', exitCode: 0 }),
      make({ status: 'executed', exitCode: 1 }),
      make({ status: 'failed' }),
      make({ status: 'rejected' }),
    ]
    for (const a of samples) {
      expect(isTerminal(displayState(a))).toBe(true)
      expect(allowedButtons(a)).toEqual([])
    }
  })

  it('shows output only after execution', () => {
    for (const s of ALL) {
      expect(showsOutput(s)).toBe(s === 'executed' || s === 'failed')
    }
  })
})
