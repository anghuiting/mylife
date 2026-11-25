import { describe, expect, it } from 'vitest'
import type { CalEvent, Entry, FoodEntry, Folder, Habit, Item, Meal, SavingGoal, Task, Tx } from '../types'
import { backupDue, docLabel, docSizes, duplicates, folderOrphans, goalOrphans, healthIssues, incomplete, jsonBytes, recipeOrphans, type HealthInput, type Raw } from './health'

const raw = (list: Record<string, Record<string, unknown> | undefined>) => Object.entries(list).map(([id, d]) => ({ id, data: () => d }))
const task = (p: Partial<Task>): Task => ({ id: 't', title: '买牛奶', notes: '', date: '2026-11-21', someday: false, repeat: 'none', category: null, important: false, status: 'open', closedAt: null, createdAt: 1000, ...p })
const habit = (p: Partial<Habit>): Habit => ({ id: 'h1', name: '喝水', emoji: '💧', category: null, kind: 'count', target: 8, unit: '杯', schedule: { type: 'daily' }, start: '2026-11-01', pauses: [], createdAt: 1, ...p })
const saving = (p: Partial<SavingGoal>): SavingGoal => ({ id: 's', name: '旅行基金', emoji: '💰', target: 1000, deadline: null, moves: [], createdAt: 1, ...p })
const folder = (id: string): Folder => ({ id, name: id, emoji: '📚', statuses: [], fields: [], layout: 'list', hidden: false, createdAt: 1 })
const item = (p: Partial<Item>): Item => ({ id: 'i', folderId: 'f', title: '书', status: null, values: {}, photos: [], link: '', tags: [], note: '', rating: null, review: '', notes: [], doneAt: null, createdAt: 1, updatedAt: 1, ...p })
const meal = (p: Partial<Meal>): Meal => ({ id: 'm', date: '2026-11-21', slot: 'lunch', recipeId: 'r', title: '番茄牛腩', emoji: '🍲', servings: 1, note: '', status: 'planned', cookedId: null, createdAt: 1, ...p })
const tx = (p: Partial<Tx>): Tx => ({ id: 'x', type: 'expense', amount: 1250, currency: 'MYR', original: null, rate: null, category: '餐饮', account: 'cash', toAccount: null, date: '2026-11-21', note: '午餐', billId: null, createdAt: 1000, ...p })
const entry = (p: Partial<Entry>): Entry => ({ id: 'e', type: 'diary', date: '2026-11-21', mood: null, title: '', body: '今天', items: [], photos: [], tags: [], place: '', createdAt: 1000, updatedAt: 1, ...p })
const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'v', title: '看牙', emoji: '🦷', note: '', start: '2026-11-21', end: '2026-11-21', time: '10:00', endTime: null, repeat: 'none', until: null, skips: [], createdAt: 1000, updatedAt: 1, ...p })
const food = (p: Partial<FoodEntry>): FoodEntry => ({ id: 'f', date: '2026-11-21', slot: 'lunch', name: '白饭', emoji: '🍚', qty: 1, serving: '1 碗', kcal: 200, ref: null, createdAt: 1000, ...p })
const none = { txs: [], tasks: [], entries: [], events: [], foods: [] }

describe('大小', () => {
  it('jsonBytes 按 UTF-8 算，中文一个字 3 个字节', () => {
    expect(jsonBytes('ab')).toBe(4)
    expect(jsonBytes('喝水')).toBe(8)
    expect(jsonBytes(undefined)).toBe(4)
  })

  it('docSizes：每一份的大小，大的在前；同一批资料不会重算', () => {
    let calls = 0
    const big = { txs: { a: { note: 'x'.repeat(500) } } }
    const docs = [{ id: '2026-11', data: () => (calls++, big) }, { id: '2026-10', data: () => ({ txs: {} }) }]
    const r: Raw = { finance: docs, habits: raw({ h1: { name: '喝水' } }) }
    const sizes = docSizes(r)
    expect(sizes.map((s) => `${s.name}/${s.id}`)).toEqual(['finance/2026-11', 'habits/h1', 'finance/2026-10'])
    expect(sizes[0].bytes).toBe(jsonBytes(big))
    docSizes({ ...r })
    expect(calls).toBe(1)
  })

  it('docLabel：看得懂的名字', () => {
    const habits = [habit({})]
    expect(docLabel('finance', '2026-11', {}, habits)).toBe('2026 年 11 月的账')
    expect(docLabel('journal', '2026-03', {}, habits)).toBe('2026 年 3 月的日记')
    expect(docLabel('habitLogs', 'h1_2026', {}, habits)).toBe('习惯「喝水」2026 年的打卡')
    expect(docLabel('habitLogs', 'gone_2025', {}, habits)).toBe('习惯「已删除的习惯」2025 年的打卡')
    expect(docLabel('items', 'x', { title: '被讨厌的勇气' }, habits)).toBe('收藏「被讨厌的勇气」')
    expect(docLabel('recipes', 'x', { name: '番茄牛腩' }, habits)).toBe('食谱「番茄牛腩」')
    expect(docLabel('meta/finance', 'finance', {}, habits)).toBe('记账设定')
    expect(docLabel('other', 'x', {}, habits)).toBe('other/x')
  })
})

describe('不完整的资料', () => {
  it('每条一份的没有 createdAt；每月一份里没有日期的一条；归档任务没有 createdAt；只有删除记号的不算', () => {
    const r: Raw = {
      tasks: raw({ ok: { title: 'a', createdAt: 1 }, bad: { title: 'b' } }),
      journal: raw({ '2026-11': { entries: { a: { date: '2026-11-02' }, b: { body: '只有内文' } }, deleted: { c: 5 } } }),
      taskArchive: raw({ '2025-10': { tasks: { a: { createdAt: 1 }, b: { status: 'done' } } } }),
      finance: raw({ '2026-11': undefined }),
    }
    expect(incomplete(r)).toEqual([
      { name: 'tasks', id: 'bad' },
      { name: 'journal', id: '2026-11', field: 'entries', entry: 'b' },
      { name: 'taskArchive', id: '2025-10', field: 'tasks', entry: 'b' },
    ])
  })
})

describe('不完整的资料（同一批不重算）', () => {
  it('同一批文档只看一次，换了的那一类才重看', () => {
    let calls = 0
    const tasks = [{ id: 'a', data: () => (calls++, { title: 'a' }) }]
    const r1: Raw = { tasks }
    expect(incomplete(r1)).toEqual([{ name: 'tasks', id: 'a' }])
    expect(incomplete({ ...r1 })).toEqual([{ name: 'tasks', id: 'a' }])
    expect(calls).toBe(1)
    incomplete({ tasks: [...tasks] })
    expect(calls).toBe(2)
  })
})

describe('断掉的关联', () => {
  it('目标：在目标里或回收站里的不算；归档的任务不查', () => {
    const list = goalOrphans({
      tasks: [task({ goalId: 'gone' }), task({ id: 't2', goalId: 'g' }), task({ id: 't3', goalId: 'binned' }), task({ id: 't4', goalId: 'gone', archived: true }), task({ id: 't5' })],
      habits: [habit({ goalId: 'gone' })],
      savings: [saving({ goalId: 'gone' })],
      goals: ['g'],
      binnedGoals: new Set(['binned']),
    })
    expect(list).toEqual([{ kind: 'task', id: 't', title: '买牛奶' }, { kind: 'habit', id: 'h1', title: '喝水' }, { kind: 'saving', id: 's', title: '旅行基金' }])
  })

  it('收藏：收藏夹在回收站里不算', () => {
    const items = [item({}), item({ id: 'i2', folderId: 'binned' }), item({ id: 'i3', folderId: 'gone' })]
    expect(folderOrphans(items, [folder('f')], [{ ...folder('binned'), deletedAt: 1 }]).map((i) => i.id)).toEqual(['i3'])
  })

  it('餐单：食谱在回收站里不算；没有食谱的不查', () => {
    const meals = [meal({}), meal({ id: 'm2', recipeId: 'binned' }), meal({ id: 'm3', recipeId: 'gone' }), meal({ id: 'm4', recipeId: null })]
    expect(recipeOrphans(meals, ['r'], new Set(['binned'])).map((m) => m.id)).toEqual(['m3'])
  })
})

describe('可能记重了', () => {
  it('一样的两笔账，相隔 1 分钟内才算', () => {
    const [d] = duplicates({ ...none, txs: [tx({}), tx({ id: 'y', createdAt: 4000 })] }, new Set())
    expect(d).toEqual({ key: 'tx:x,y', what: '11月21日两笔一样的支出', sub: '餐饮 午餐 RM 12.50 · 相隔 3 秒', go: { page: 'finance', target: { id: 'x' } } })
    expect(duplicates({ ...none, txs: [tx({}), tx({ id: 'y', createdAt: 121000 })] }, new Set())).toEqual([])
    expect(duplicates({ ...none, txs: [tx({}), tx({ id: 'y', createdAt: 4000, note: '晚餐' })] }, new Set())).toEqual([])
  })

  it('按过「不是重复」的不再提；三笔写 3 笔', () => {
    expect(duplicates({ ...none, txs: [tx({}), tx({ id: 'y', createdAt: 4000 })] }, new Set(['tx:x,y']))).toEqual([])
    const [d] = duplicates({ ...none, txs: [tx({}), tx({ id: 'y', createdAt: 4000 }), tx({ id: 'z', createdAt: 50000 })] }, new Set())
    expect(d.what).toBe('11月21日 3 笔一样的支出')
    expect(d.key).toBe('tx:x,y,z')
  })

  it('任务、日记、事件、饮食也查', () => {
    const list = duplicates({
      txs: [],
      tasks: [task({}), task({ id: 't2', createdAt: 2000 })],
      entries: [entry({}), entry({ id: 'e2', createdAt: 2000 })],
      events: [ev({}), ev({ id: 'v2', createdAt: 2000 })],
      foods: [food({}), food({ id: 'f2', createdAt: 2000 })],
    }, new Set())
    expect(list.map((d) => [d.what, d.go])).toEqual([
      ['两件一样的任务「买牛奶」', { page: 'tasks', target: { id: 't' } }],
      ['11月21日两篇一样的日记', { page: 'journal', target: { id: 'e' } }],
      ['两个一样的事件「看牙」', { page: 'calendar', target: { date: '2026-11-21', id: 'v' } }],
      ['11月21日两笔一样的饮食', { page: 'wellness', target: { tab: 'diet', date: '2026-11-21' } }],
    ])
  })
})

describe('要提醒的', () => {
  const now = Date.parse('2026-11-25T12:00:00')
  const ok: HealthInput = { photoBytes: 0, largest: null, lastBackup: now, now, syncErrors: 0, goals: [], folders: [], recipes: [], dups: [], incomplete: [] }

  it('backupDue：没有纪录或超过 30 天', () => {
    expect(backupDue(null, now)).toBe(true)
    expect(backupDue(now - 31 * 864e5, now)).toBe(true)
    expect(backupDue(now - 29 * 864e5, now)).toBe(false)
  })

  it('都正常就没有建议；照片 80%、单份 70% 才提醒；顺序固定', () => {
    expect(healthIssues(ok)).toEqual([])
    expect(healthIssues({ ...ok, photoBytes: 0.79 * 1073741824, largest: { label: 'a', bytes: 0.69 * 1048576 } })).toEqual([])
    const all = healthIssues({
      ...ok, photoBytes: 0.8 * 1073741824, largest: { label: '2026 年 11 月的账', bytes: 0.72 * 1048576 }, lastBackup: null, syncErrors: 2,
      goals: [{ kind: 'task', id: 't', title: 'x' }], folders: [item({})], recipes: [meal({})], dups: [{ key: 'k', what: 'w', sub: 's', go: { page: 'tasks', target: {} } }], incomplete: [{ name: 'tasks', id: 'b' }],
    })
    expect(all.map((i) => i.kind)).toEqual(['photos', 'doc', 'backup', 'sync', 'goals', 'folder', 'recipe', 'dup', 'incomplete'])
    expect(all[1]).toEqual({ kind: 'doc', label: '2026 年 11 月的账', pct: 72 })
  })
})
