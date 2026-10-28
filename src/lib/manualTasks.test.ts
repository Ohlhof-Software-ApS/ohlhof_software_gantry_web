import { describe, expect, it, vi } from 'vitest'
import {
  changeManualTaskState,
  countOpen,
  groupByRun,
  inboxBadgeCount,
  openTasks,
  taskHeading,
  withoutTask,
} from './manualTasks'
import type { ManualTaskLike } from './manualTasks'

function task(partial: Partial<ManualTaskLike>): ManualTaskLike {
  return { id: 1, runId: 'r', kind: 'other', target: '', text: 'x', state: 'open', ...partial }
}

describe('openTasks', () => {
  it('keeps open tasks and drops done and dismissed ones', () => {
    const list = [
      task({ id: 1, state: 'open' }),
      task({ id: 2, state: 'done' }),
      task({ id: 3, state: 'dismissed' }),
      task({ id: 4, state: ' Open ' }),
    ]
    expect(openTasks(list).map((t) => t.id)).toEqual([1, 4])
    expect(countOpen(list)).toBe(2)
    expect(list).toHaveLength(4)
  })
})

describe('groupByRun', () => {
  const list = [
    task({ id: 1, runId: '2026-10-26_1200_ws_b', text: 'old a' }),
    task({ id: 2, runId: '2026-10-27_0900_ws_a', text: 'new a' }),
    task({ id: 3, runId: '2026-10-26_1200_ws_b', text: 'old b' }),
    task({ id: 4, runId: '2026-10-27_0900_ws_a', text: 'new b' }),
    task({ id: 5, runId: '2026-10-27_0900_ws_a', state: 'done' }),
    task({ id: 6, runId: '', text: 'no run' }),
  ]

  it('orders newest run first and keeps input order inside a group', () => {
    const groups = groupByRun(list)
    expect(groups.map((g) => g.runId)).toEqual(['2026-10-27_0900_ws_a', '2026-10-26_1200_ws_b', ''])
    expect(groups[0].tasks.map((t) => t.id)).toEqual([2, 4])
    expect(groups[1].tasks.map((t) => t.id)).toEqual([1, 3])
  })

  it('excludes non-open tasks', () => {
    const ids = groupByRun(list).flatMap((g) => g.tasks.map((t) => t.id))
    expect(ids).not.toContain(5)
  })
})

describe('withoutTask', () => {
  it('removes exactly the marked task by numeric and by string id', () => {
    const list = [task({ id: 1 }), task({ id: 2 }), task({ id: '3' })]
    expect(withoutTask(list, 2).map((t) => t.id)).toEqual([1, '3'])
    expect(withoutTask(list, '1').map((t) => t.id)).toEqual([2, '3'])
    expect(withoutTask(list, 3).map((t) => t.id)).toEqual([1, 2])
    expect(list).toHaveLength(3)
  })

  it('drops the task from the groups and removes an emptied group', () => {
    const list = [
      task({ id: 1, runId: '2026-10-27_0900_ws_a' }),
      task({ id: 2, runId: '2026-10-26_1200_ws_b' }),
      task({ id: 3, runId: '2026-10-27_0900_ws_a' }),
    ]
    const after = groupByRun(withoutTask(list, 2))
    expect(after.map((g) => g.runId)).toEqual(['2026-10-27_0900_ws_a'])
    expect(after.flatMap((g) => g.tasks.map((t) => t.id))).toEqual([1, 3])
  })
})

describe('taskHeading', () => {
  it('adds the target when present', () => {
    expect(taskHeading(task({ kind: 'env', target: 'ROOM_DB_URL' }))).toBe('env · ROOM_DB_URL')
  })

  it('shows only the kind without a target and other for a blank kind', () => {
    expect(taskHeading(task({ kind: 'server', target: '  ' }))).toBe('server')
    expect(taskHeading(task({ kind: ' ', target: '' }))).toBe('other')
  })
})

describe('inboxBadgeCount', () => {
  it('sums waiting escalations and open manual tasks', () => {
    expect(inboxBadgeCount(2, 3)).toBe(5)
    expect(inboxBadgeCount(0, 4)).toBe(4)
  })

  it('counts missing, non-finite or negative parts as 0', () => {
    expect(inboxBadgeCount(3, undefined)).toBe(3)
    expect(inboxBadgeCount(null, 2)).toBe(2)
    expect(inboxBadgeCount(NaN, -1)).toBe(0)
    expect(inboxBadgeCount(Infinity, 1)).toBe(1)
  })
})

describe('changeManualTaskState', () => {
  const list = [task({ id: 1 }), task({ id: 2 }), task({ id: 3, state: 'done' })]

  it('marks a task done through the setter and removes it from the open list', async () => {
    const setter = vi.fn(async () => ({ task: {} }))
    const remaining = await changeManualTaskState(list, 1, 'done', setter)
    expect(setter).toHaveBeenCalledTimes(1)
    expect(setter).toHaveBeenCalledWith(1, 'done')
    expect(remaining.map((t) => t.id)).toEqual([2])
    expect(list).toHaveLength(3)
  })

  it('dismisses a task through the setter and removes it from the open list', async () => {
    const setter = vi.fn(async () => ({ task: {} }))
    const remaining = await changeManualTaskState(list, '2', 'dismissed', setter)
    expect(setter).toHaveBeenCalledWith('2', 'dismissed')
    expect(remaining.map((t) => t.id)).toEqual([1])
  })

  it('keeps the task and surfaces the error message when the setter fails', async () => {
    const setter = vi.fn(async () => {
      throw new Error('unknown task')
    })
    await expect(changeManualTaskState(list, 1, 'done', setter)).rejects.toThrow('unknown task')
    expect(setter).toHaveBeenCalledWith(1, 'done')
    expect(list.map((t) => t.id)).toEqual([1, 2, 3])
    expect(openTasks(list).map((t) => t.id)).toContain(1)
  })

  it('turns a non-Error rejection into an Error with its text', async () => {
    const setter = vi.fn(() => Promise.reject('offline'))
    let caught: unknown
    try {
      await changeManualTaskState(list, 2, 'dismissed', setter)
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).message).toBe('offline')
  })
})
