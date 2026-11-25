import { describe, expect, it } from 'vitest'
import { chunk, mergeSettings, needsUpgrade, parseBackupFile, restorePreview, restoreWrites, SCHEMA_VERSION, type Backup, type Data, type Rec, type Write } from './backup'

type Doc = Record<string, unknown>

// 假的资料库：照 Firestore 的 set / mergeFields 规则写
function apply(store: Map<string, Doc>, writes: Write[]) {
  for (const w of writes) {
    const key = w.path.join('/')
    if (w.remove) {
      const doc: Doc = structuredClone(store.get(key) ?? {})
      for (const [m, k] of w.remove) delete (doc[m] as Doc | undefined)?.[k]
      store.set(key, doc)
      continue
    }
    if (!w.fields) {
      store.set(key, structuredClone(w.data))
      continue
    }
    const doc: Doc = structuredClone(store.get(key) ?? {})
    for (const f of w.fields) {
      if (typeof f === 'string') doc[f] = structuredClone(w.data[f])
      else {
        const [m, k] = f
        doc[m] = { ...(doc[m] as Doc | undefined), [k]: structuredClone((w.data[m] as Doc)[k]) }
      }
    }
    store.set(key, doc)
  }
  return store
}

const empty = (): Backup => ({
  app: 'mylife', schemaVersion: SCHEMA_VERSION, exportedAt: '2026-11-24T00:00:00.000Z',
  tasks: [], habits: [], habitLogs: [], finance: [], bills: [], savings: [], journal: [], wellness: [], sopRuns: [], items: [], goals: [], events: [], recipes: [], meals: [], grocery: [], food: [], foods: [], taskArchive: [],
  settings: null, financeSettings: null, wellnessSettings: null, collectionsSettings: null,
})

const sample = (): Backup => ({
  ...empty(),
  tasks: [{ id: 't1', title: '交报告' }],
  habits: [{ id: 'h1', name: '喝水' }],
  habitLogs: [{ id: 'h1_2026', habitId: 'h1', year: 2026, days: { '2026-11-01': { v: 3 } } }],
  finance: [{ id: '2026-11', month: '2026-11', txs: { a: { amount: 100 }, b: { amount: 200 } } }],
  journal: [{ id: '2026-11', month: '2026-11', entries: { e1: { title: '一天' } } }],
  wellness: [{ id: '2026-11', month: '2026-11', days: { '2026-11-01': { mood: 2 } } }],
  sopRuns: [{ id: 's1_2026', sopId: 's1', year: 2026, runs: { '2026-11-01': { done: [], complete: true, at: 1 } } }],
  items: [{ id: 'i1', title: '书' }],
  goals: [{ id: 'g1', title: '跑完半马' }],
  events: [{ id: 'ev1', title: '牙医' }],
  recipes: [{ id: 'rc1', name: '番茄炒蛋' }],
  meals: [{ id: '2026-11', month: '2026-11', meals: { m1: { date: '2026-11-24', title: '番茄炒蛋' } } }],
  grocery: [{ id: 'g1', name: '买菜', items: { i1: { name: '番茄' } } }],
  food: [{ id: '2026-11', month: '2026-11', foods: { f1: { date: '2026-11-24', name: '白饭' } } }],
  foods: [{ id: 'mf1', name: '妈妈的汤' }],
  settings: { categories: [{ name: '个人', color: '#a99bd0' }] },
  financeSettings: { accounts: [{ id: 'cash', name: '现金' }], budget: { total: 100 } },
})

const asStore = (b: Backup) => apply(new Map(), restoreWrites(b, empty()))

// 假资料库读回来，当成「现在的资料」
function toData(store: Map<string, Doc>): Data {
  const d = empty()
  const meta: Record<string, keyof Data> = { settings: 'settings', finance: 'financeSettings', wellness: 'wellnessSettings', collections: 'collectionsSettings' }
  for (const [key, doc] of store) {
    const [col, id] = key.split('/')
    if (col === 'meta') (d as Record<string, unknown>)[meta[id]] = doc
    else (d[col as 'tasks'] as Rec[]).push({ ...doc, id })
  }
  return d
}

describe('parseBackupFile', () => {
  it('认出资料备份', () => {
    const r = parseBackupFile(JSON.stringify(sample()))
    expect(r.kind).toBe('data')
    if (r.kind === 'data') expect(r.backup.tasks).toHaveLength(1)
  })

  it('没有版本号的旧备份当作版本 1，缺的模块当成空的', () => {
    const r = parseBackupFile(JSON.stringify({ exportedAt: '2026-11-01T00:00:00Z', tasks: [{ id: 't1' }], settings: null }))
    expect(r.kind).toBe('data')
    if (r.kind === 'data') {
      expect(r.backup.schemaVersion).toBe(SCHEMA_VERSION)
      expect(r.backup.items).toEqual([])
      expect(r.backup.collectionsSettings).toBeNull()
    }
  })

  it('版本 1 的备份升到现在的版本', () => {
    const r = parseBackupFile(JSON.stringify({ ...sample(), schemaVersion: 1 }))
    expect(r.kind === 'data' && r.backup.schemaVersion).toBe(SCHEMA_VERSION)
  })

  it('版本 2 的备份升到现在的版本（归档不用转换）', () => {
    const r = parseBackupFile(JSON.stringify({ ...sample(), schemaVersion: 2 }))
    expect(r.kind === 'data' && r.backup.schemaVersion).toBe(SCHEMA_VERSION)
    expect(r.kind === 'data' && r.backup.taskArchive).toEqual([])
  })

  it('版本 3 的备份升到 4，资料不变（以前的习惯安排、预算、回顾都是新加的栏位）', () => {
    expect(SCHEMA_VERSION).toBe(4)
    const r = parseBackupFile(JSON.stringify({ ...sample(), schemaVersion: 3 }))
    expect(r.kind === 'data' && r.backup).toEqual({ ...sample(), schemaVersion: 4 })
  })

  it('较新 App 的备份不让导入', () => {
    const r = parseBackupFile(JSON.stringify({ ...sample(), schemaVersion: SCHEMA_VERSION + 1 }))
    expect(r).toEqual({ kind: 'error', message: '这份备份来自较新的 App，请先更新 App' })
  })

  it('认出照片备份，空的也算', () => {
    expect(parseBackupFile('{"p1":"data:image/jpeg;base64,AAA"}')).toEqual({ kind: 'photos', photos: { p1: 'data:image/jpeg;base64,AAA' } })
    expect(parseBackupFile('{\n}')).toEqual({ kind: 'photos', photos: {} })
  })

  it('不是备份的文件', () => {
    const bad = { kind: 'error', message: '这不是 MyLife 的备份文件' }
    expect(parseBackupFile('hello')).toEqual(bad)
    expect(parseBackupFile('[1,2]')).toEqual(bad)
    expect(parseBackupFile('{"a":1}')).toEqual(bad)
    expect(parseBackupFile(JSON.stringify({ exportedAt: 'x', tasks: [{ title: '没有 id' }] }))).toEqual(bad)
    expect(parseBackupFile(JSON.stringify({ ...sample(), app: 'other' }))).toEqual(bad)
  })
})

describe('mergeSettings', () => {
  it('有 id 的按 id 合并：同一项用备份的，现在才有的接在后面', () => {
    const cur = { accounts: [{ id: 'cash', name: '钱包' }, { id: 'card2', name: '卡 2' }] }
    const bak = { accounts: [{ id: 'cash', name: '现金' }, { id: 'card1', name: '卡 1' }] }
    expect(mergeSettings(cur, bak).accounts).toEqual([{ id: 'cash', name: '现金' }, { id: 'card1', name: '卡 1' }, { id: 'card2', name: '卡 2' }])
  })

  it('有名字的按名字合并，文字清单取并集', () => {
    const cur = { categories: [{ name: '个人', color: 'a' }, { name: '旅行', color: 'b' }], symptoms: ['头痛', '背痛'] }
    const bak = { categories: [{ name: '个人', color: 'c' }], symptoms: ['头痛', '胃痛'] }
    const m = mergeSettings(cur, bak)
    expect(m.categories).toEqual([{ name: '个人', color: 'c' }, { name: '旅行', color: 'b' }])
    expect(m.symptoms).toEqual(['头痛', '胃痛', '背痛'])
  })

  it('其他栏位用备份的；只有现在才有的栏位保留；现在没有就是备份', () => {
    const m = mergeSettings({ budget: { total: 5 }, newField: 1 }, { budget: { total: 9 } })
    expect(m).toEqual({ budget: { total: 9 }, newField: 1 })
    expect(mergeSettings(null, { budget: { total: 9 } })).toEqual({ budget: { total: 9 } })
  })
})

describe('restoreWrites', () => {
  it('恢复到空的资料库 = 备份', () => {
    const s = asStore(sample())
    expect(s.get('tasks/t1')).toEqual({ title: '交报告' })
    expect(s.get('goals/g1')).toEqual({ title: '跑完半马' })
    expect(s.get('events/ev1')).toEqual({ title: '牙医' })
    expect(s.get('recipes/rc1')).toEqual({ name: '番茄炒蛋' })
    expect(s.get('grocery/g1')).toEqual({ name: '买菜', items: { i1: { name: '番茄' } } })
    expect(s.get('foods/mf1')).toEqual({ name: '妈妈的汤' })
    expect((s.get('food/2026-11')!.foods as Record<string, unknown>).f1).toEqual({ date: '2026-11-24', name: '白饭' })
    expect((s.get('meals/2026-11')!.meals as Record<string, unknown>).m1).toEqual({ date: '2026-11-24', title: '番茄炒蛋' })
    expect(s.get('finance/2026-11')).toEqual({ month: '2026-11', txs: { a: { amount: 100 }, b: { amount: 200 } } })
    expect(s.get('habitLogs/h1_2026')).toEqual({ habitId: 'h1', year: 2026, days: { '2026-11-01': { v: 3 } } })
    expect(s.get('meta/settings')).toEqual({ categories: [{ name: '个人', color: '#a99bd0' }] })
    expect(s.get('meta/finance')).toEqual({ accounts: [{ id: 'cash', name: '现金' }], budget: { total: 100 } })
    expect(s.get('journal/2026-11')).toEqual({ month: '2026-11', entries: { e1: { title: '一天' } } })
    expect(s.get('wellness/2026-11')).toEqual({ month: '2026-11', days: { '2026-11-01': { mood: 2 } } })
    expect(s.get('sopRuns/s1_2026')).toEqual({ sopId: 's1', year: 2026, runs: { '2026-11-01': { done: [], complete: true, at: 1 } } })
    expect(s.has('meta/wellness')).toBe(false) // 备份里没有的设置不写
  })

  it('恢复两次结果一样（第二次和第一次的结果合并）', () => {
    const once = asStore(sample())
    const twice = apply(structuredClone(once), restoreWrites(sample(), toData(once)))
    expect(twice).toEqual(once)
  })

  it('没有记录的月份只写月份栏位；什么都没有就不写', () => {
    const b = { ...empty(), finance: [{ id: '2026-10', month: '2026-10', txs: {} }], journal: [{ id: '2026-09', entries: {} }] }
    const s = asStore(b)
    expect(s.get('finance/2026-10')).toEqual({ month: '2026-10' })
    expect(s.has('journal/2026-09')).toBe(false)
  })

  it('备份之后换到别的月份的记录：放回原来的月份，新月份那份拿掉', () => {
    const s = asStore(sample())
    s.set('finance/2026-11', { month: '2026-11', txs: { b: { amount: 200 } } })
    s.set('finance/2026-12', { month: '2026-12', txs: { a: { amount: 150 }, d: { amount: 1 } } })
    apply(s, restoreWrites(sample(), toData(s)))
    expect(s.get('finance/2026-11')).toEqual({ month: '2026-11', txs: { a: { amount: 100 }, b: { amount: 200 } } })
    expect(s.get('finance/2026-12')).toEqual({ month: '2026-12', txs: { d: { amount: 1 } }, deleted: { a: expect.any(Number) } })
    expect(restorePreview(sample(), toData(asStore(sample()))).find((r) => r.label === '记账流水')).toEqual({ label: '记账流水', total: 2, existing: 2 })
  })

  it('同一个月里备份之后新记的保留，同一条用备份的', () => {
    const s = asStore(sample())
    s.set('finance/2026-11', { month: '2026-11', txs: { a: { amount: 999 }, c: { amount: 300 } } })
    apply(s, restoreWrites(sample(), empty()))
    expect(s.get('finance/2026-11')).toEqual({ month: '2026-11', txs: { a: { amount: 100 }, c: { amount: 300 }, b: { amount: 200 } } })
  })

  it('每条一份的整份盖掉，备份之后新加的不删', () => {
    const s = asStore(sample())
    s.set('tasks/t1', { title: '改过', extra: true })
    s.set('tasks/t2', { title: '新的' })
    apply(s, restoreWrites(sample(), empty()))
    expect(s.get('tasks/t1')).toEqual({ title: '交报告' })
    expect(s.get('tasks/t2')).toEqual({ title: '新的' })
  })

  it('删除记号一条条写，现在别的记号保留', () => {
    const b = { ...empty(), journal: [{ id: '2026-11', month: '2026-11', entries: { e1: { title: '删了' } }, deleted: { e1: 5 } }] }
    const s = new Map<string, Doc>([['journal/2026-11', { month: '2026-11', entries: { e9: { title: '后来删的' } }, deleted: { e9: 7 } }]])
    apply(s, restoreWrites(b, toData(s)))
    expect(s.get('journal/2026-11')).toEqual({ month: '2026-11', entries: { e9: { title: '后来删的' }, e1: { title: '删了' } }, deleted: { e9: 7, e1: 5 } })
  })

  it('备份里没删的记录，现在有删除记号就清掉', () => {
    const s = asStore(sample())
    s.set('finance/2026-11', { month: '2026-11', txs: { a: { amount: 100 }, b: { amount: 200 } }, deleted: { a: 9 } })
    apply(s, restoreWrites(sample(), toData(s)))
    expect(s.get('finance/2026-11')).toEqual({ month: '2026-11', txs: { a: { amount: 100 }, b: { amount: 200 } }, deleted: {} })
  })

  it('现在的设置里和默认值一样的项不保留（新设备自动存的）', () => {
    const defaults = { financeSettings: { accounts: [{ id: 'cash', name: '现金' }, { id: 'card', name: '信用卡' }] } }
    const cur = { ...empty(), financeSettings: { accounts: [{ id: 'card', name: '信用卡' }, { id: 'mine', name: '自己加的' }] } }
    const b = { ...empty(), financeSettings: { accounts: [{ id: 'cash', name: '现金' }] } }
    const w = restoreWrites(b, cur, defaults).find((x) => x.path.join('/') === 'meta/finance')!
    expect(w.data.accounts).toEqual([{ id: 'cash', name: '现金' }, { id: 'mine', name: '自己加的' }])
  })

  it('设置和现在的合并，账户不会不见', () => {
    const cur = { ...empty(), financeSettings: { accounts: [{ id: 'card2', name: '卡 2' }] } }
    const w = restoreWrites(sample(), cur).find((x) => x.path.join('/') === 'meta/finance')!
    expect(w.data.accounts).toEqual([{ id: 'cash', name: '现金' }, { id: 'card2', name: '卡 2' }])
  })
})

describe('restoreWrites：任务归档', () => {
  const done = { title: '旧任务', status: 'done', closedAt: 1, createdAt: 1 }
  it('备份里归档的任务，现在在任务清单里（有没有删都算）：写回任务清单', () => {
    const backup = { ...empty(), taskArchive: [{ id: '2026-09', month: '2026-09', tasks: { a: done, b: done, c: done } }] }
    const cur = { ...empty(), tasks: [{ id: 'a', ...done, status: 'open' }, { id: 'b', ...done, deletedAt: 5 }] }
    const store = apply(new Map(), restoreWrites(backup, cur))
    expect(store.get('tasks/a')).toEqual(done)
    expect(store.get('tasks/b')).toEqual(done)
    expect(Object.keys(store.get('taskArchive/2026-09')!.tasks as Doc)).toEqual(['c'])
  })
  it('备份里在任务清单的任务，现在已经归档：写任务清单，归档里那份拿掉并留记号（以后永久删除也不会从归档冒出来）', () => {
    const backup = { ...empty(), tasks: [{ id: 'a', ...done }] }
    const cur = { ...empty(), taskArchive: [{ id: '2026-09', month: '2026-09', tasks: { a: done, b: done } }] }
    const store = apply(new Map([['taskArchive/2026-09', { month: '2026-09', tasks: { a: done, b: done } }]]), restoreWrites(backup, cur, {}, 7))
    expect(store.get('tasks/a')).toEqual(done)
    expect(store.get('taskArchive/2026-09')).toEqual({ month: '2026-09', tasks: { b: done }, deleted: { a: 7 } })
  })
  it('收藏夹：恢复后 folders 里有的，从 deletedFolders 拿掉', () => {
    const f = { id: 'b', name: '书' }
    const backup = { ...empty(), collectionsSettings: { folders: [f] } }
    const cur = { ...empty(), collectionsSettings: { folders: [], deletedFolders: [{ ...f, deletedAt: 1 }, { id: 'c', name: '酒', deletedAt: 2 }] } }
    const w = restoreWrites(backup, cur).find((x) => x.path.join('/') === 'meta/collections')!
    expect(w.data).toEqual({ folders: [f], deletedFolders: [{ id: 'c', name: '酒', deletedAt: 2 }] })
  })
})

describe('needsUpgrade', () => {
  it('服务器确认版本比较旧或还没有才升级；本机缓存的不算', () => {
    expect(needsUpgrade(undefined, false)).toBe(true)
    expect(needsUpgrade(SCHEMA_VERSION - 1, false)).toBe(true)
    expect(needsUpgrade(SCHEMA_VERSION, false)).toBe(false)
    expect(needsUpgrade(SCHEMA_VERSION + 1, false)).toBe(false)
    expect(needsUpgrade(undefined, true)).toBe(false)
  })
})

describe('restorePreview', () => {
  it('每个模块几条，其中几条现在已经有', () => {
    const cur = { ...empty(), tasks: [{ id: 't1' }, { id: 't9' }], finance: [{ id: '2026-11', month: '2026-11', txs: { a: {}, z: {} } }] }
    const rows = restorePreview(sample(), cur)
    expect(rows.find((r) => r.label === '任务')).toEqual({ label: '任务', total: 1, existing: 1 })
    expect(rows.find((r) => r.label === '记账流水')).toEqual({ label: '记账流水', total: 2, existing: 1 })
    expect(rows.find((r) => r.label === '日记')).toEqual({ label: '日记', total: 1, existing: 0 })
    expect(rows.find((r) => r.label === '日历事件')).toEqual({ label: '日历事件', total: 1, existing: 0 })
    expect(rows.find((r) => r.label === '固定支出')).toBeUndefined() // 备份里没有的不列
  })
  it('任务那一行把归档的算进去', () => {
    const backup = { ...empty(), tasks: [{ id: 't1' }, { id: 't2' }, { id: 't3' }], taskArchive: [{ id: '2026-09', month: '2026-09', tasks: { a: {}, b: {} } }] }
    const cur = { ...empty(), tasks: [{ id: 'a' }], taskArchive: [{ id: '2026-08', month: '2026-08', tasks: { t1: {} } }] }
    expect(restorePreview(backup, cur).find((r) => r.label === '任务')).toEqual({ label: '任务', total: 5, existing: 2 })
  })
})

describe('chunk', () => {
  const size = (n: number) => n
  it('按项数和大小分批', () => {
    expect(chunk([1, 1, 1, 1, 1], size, 2, 100)).toEqual([[1, 1], [1, 1], [1]])
    expect(chunk([40, 40, 40], size, 10, 100)).toEqual([[40, 40], [40]])
  })
  it('单项超过上限时自己一批', () => {
    expect(chunk([10, 500, 10], size, 10, 100)).toEqual([[10], [500], [10]])
    expect(chunk([], size, 10, 100)).toEqual([])
  })
})
