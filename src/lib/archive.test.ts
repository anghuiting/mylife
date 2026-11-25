import { describe, expect, it } from 'vitest'
import type { Task } from '../types'
import { archiveIndex, archiveMonth, archivePlan, dropFromArchive, mergeTasks, toArchive, unarchivePlan, type StoredTask } from './archive'
import { DELETE } from './sync'

const DAY = 86_400_000
const NOW = new Date(2026, 10, 25, 12).getTime()
const task = (p: Partial<StoredTask> = {}): StoredTask => ({
  id: 't', title: '买牛奶', notes: '', date: null, someday: false, repeat: 'none', category: null, important: false,
  status: 'done', closedAt: NOW - 31 * DAY, nextId: null, createdAt: 1, ...p,
})
const { id: _, ...stored } = task()

describe('toArchive', () => {
  it('完成或取消满 30 天的才归档', () => {
    const list = [
      task({ id: 'a' }),
      task({ id: 'b', closedAt: NOW - 30 * DAY }),
      task({ id: 'c', status: 'cancelled' }),
      task({ id: 'd', status: 'open', closedAt: null }),
    ]
    expect(toArchive(list, NOW).map((t) => t.id)).toEqual(['a', 'c'])
  })
  it('没有 closedAt、在回收站、残缺、已经归档的不动', () => {
    const list = [
      task({ id: 'a', closedAt: null }),
      task({ id: 'b', deletedAt: NOW - 40 * DAY }),
      { ...task({ id: 'c' }), createdAt: undefined } as unknown as StoredTask,
      task({ id: 'd', archived: true }),
    ]
    expect(toArchive(list, NOW)).toEqual([])
  })
})

describe('archiveMonth', () => {
  it('用本地的月份', () => {
    expect(archiveMonth(task({ closedAt: new Date(2026, 9, 31, 23, 30).getTime() }))).toBe('2026-10')
  })
})

describe('mergeTasks', () => {
  const arch = (month: string, tasks: Record<string, unknown>, deleted: Record<string, number> = {}) => ({ month, data: { month, tasks, deleted } })

  it('任务清单 + 归档的（标 archived）', () => {
    const out = mergeTasks([task({ id: 'a', status: 'open', closedAt: null })], [arch('2026-09', { b: stored })])
    expect(out.map((t) => [t.id, !!t.archived])).toEqual([['a', false], ['b', true]])
  })
  it('两边都有：用任务清单那份，在回收站里的也算；残缺的不算', () => {
    const docs = [
      task({ id: 'a', title: '清单里的' }),
      task({ id: 'b', deletedAt: NOW }),
      { id: 'c', title: '只写回了改的栏位' } as unknown as StoredTask,
    ]
    const out = mergeTasks(docs, [arch('2026-09', { a: stored, b: stored, c: stored })])
    expect(out.map((t) => [t.id, t.title, !!t.archived])).toEqual([['a', '清单里的', false], ['c', '买牛奶', true]])
  })
  it('有删除记号的、残缺的跳过；同一个在两个月份只留后面那个月的', () => {
    const out = mergeTasks([], [
      arch('2026-10', { a: { ...stored, title: '十月' } }),
      arch('2026-09', { a: { ...stored, title: '九月' }, b: stored, c: { title: '残缺' } }, { b: 5 }),
    ])
    expect(out.map((t) => [t.id, t.title])).toEqual([['a', '十月']])
  })
})

describe('archiveIndex', () => {
  it('每个 id 在哪几个月份（跳过有删除记号的）', () => {
    const idx = archiveIndex([
      { month: '2026-09', data: { tasks: { a: stored, b: stored }, deleted: { b: 1 } } },
      { month: '2026-10', data: { tasks: { a: stored } } },
    ])
    expect(Object.fromEntries(idx)).toEqual({ a: ['2026-09', '2026-10'] })
  })
})

describe('archivePlan', () => {
  it('写进完成的月份并清掉那里的记号；别的月份有同一个就拿掉并留记号', () => {
    const t = task({ id: 'a', closedAt: new Date(2026, 9, 5).getTime() })
    const plan = archivePlan(t, new Map([['a', ['2026-09', '2026-10']]]), NOW)
    const { id: _id, ...data } = t
    expect(plan).toEqual([
      { month: '2026-10', writes: [{ path: ['month'], value: '2026-10' }, { path: ['tasks', 'a'], value: data }, { path: ['deleted', 'a'], value: DELETE }] },
      { month: '2026-09', writes: [{ path: ['tasks', 'a'], value: DELETE }, { path: ['deleted', 'a'], value: NOW }] },
    ])
  })
  it('不写 archived', () => {
    const [w] = archivePlan(task({ id: 'a', archived: true }), new Map(), NOW)
    expect(w.writes[1].value).not.toHaveProperty('archived')
  })
})

describe('unarchivePlan', () => {
  it('搬回任务清单（套上修改、不带 id 和 archived），归档里拿掉并留记号', () => {
    const t: Task = { ...task({ id: 'a', closedAt: new Date(2026, 9, 5).getTime() }), archived: true }
    const plan = unarchivePlan(t, { status: 'open', closedAt: null, notes: undefined }, new Map([['a', ['2026-10']]]), NOW)
    expect(plan.task).toMatchObject({ title: '买牛奶', status: 'open', closedAt: null, createdAt: 1 })
    expect(plan.task).not.toHaveProperty('id')
    expect(plan.task).not.toHaveProperty('archived')
    expect(plan.task).not.toHaveProperty('notes')
    expect(plan.archive).toEqual([{ month: '2026-10', writes: [{ path: ['tasks', 'a'], value: DELETE }, { path: ['deleted', 'a'], value: NOW }] }])
  })
  it('删除归档的：搬回来并写 deletedAt；不知道在哪个月就用完成的月份', () => {
    const t: Task = { ...task({ id: 'a', closedAt: new Date(2026, 9, 5).getTime() }), archived: true }
    const plan = unarchivePlan(t, { deletedAt: NOW }, new Map(), NOW)
    expect(plan.task).toMatchObject({ deletedAt: NOW, status: 'done' })
    expect(plan.archive.map((w) => w.month)).toEqual(['2026-10'])
  })
})

describe('dropFromArchive', () => {
  it('从归档的每个月份拿掉并留记号（永久删除任务时用，免得归档的那份冒出来）', () => {
    expect(dropFromArchive('a', new Map([['a', ['2026-09', '2026-10']]]), NOW)).toEqual([
      { month: '2026-09', writes: [{ path: ['tasks', 'a'], value: DELETE }, { path: ['deleted', 'a'], value: NOW }] },
      { month: '2026-10', writes: [{ path: ['tasks', 'a'], value: DELETE }, { path: ['deleted', 'a'], value: NOW }] },
    ])
    expect(dropFromArchive('x', new Map(), NOW)).toEqual([])
  })
})
