import { describe, expect, it } from 'vitest'
import { chunk, mergeSettings, parseBackupFile, restorePreview, restoreWrites, SCHEMA_VERSION, type Backup, type Write } from './backup'

type Doc = Record<string, unknown>

// 假的资料库：照 Firestore 的 set / mergeFields 规则写
function apply(store: Map<string, Doc>, writes: Write[]) {
  for (const w of writes) {
    const key = w.path.join('/')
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
  tasks: [], habits: [], habitLogs: [], finance: [], bills: [], savings: [], journal: [], wellness: [], sopRuns: [], items: [],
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
  settings: { categories: [{ name: '个人', color: '#a99bd0' }] },
  financeSettings: { accounts: [{ id: 'cash', name: '现金' }], budget: { total: 100 } },
})

const asStore = (b: Backup) => apply(new Map(), restoreWrites(b, empty()))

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
    expect(s.get('finance/2026-11')).toEqual({ month: '2026-11', txs: { a: { amount: 100 }, b: { amount: 200 } } })
    expect(s.get('habitLogs/h1_2026')).toEqual({ habitId: 'h1', year: 2026, days: { '2026-11-01': { v: 3 } } })
    expect(s.get('meta/settings')).toEqual({ categories: [{ name: '个人', color: '#a99bd0' }] })
    expect(s.get('meta/finance')).toEqual({ accounts: [{ id: 'cash', name: '现金' }], budget: { total: 100 } })
    expect(s.has('meta/wellness')).toBe(false) // 备份里没有的设置不写
  })

  it('恢复两次结果一样', () => {
    const once = asStore(sample())
    const twice = apply(structuredClone(once), restoreWrites(sample(), empty()))
    expect(twice).toEqual(once)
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

  it('设置和现在的合并，账户不会不见', () => {
    const cur = { ...empty(), financeSettings: { accounts: [{ id: 'card2', name: '卡 2' }] } }
    const w = restoreWrites(sample(), cur).find((x) => x.path.join('/') === 'meta/finance')!
    expect(w.data.accounts).toEqual([{ id: 'cash', name: '现金' }, { id: 'card2', name: '卡 2' }])
  })
})

describe('restorePreview', () => {
  it('每个模块几条，其中几条现在已经有', () => {
    const cur = { ...empty(), tasks: [{ id: 't1' }, { id: 't9' }], finance: [{ id: '2026-11', month: '2026-11', txs: { a: {}, z: {} } }] }
    const rows = restorePreview(sample(), cur)
    expect(rows.find((r) => r.label === '任务')).toEqual({ label: '任务', total: 1, existing: 1 })
    expect(rows.find((r) => r.label === '记账流水')).toEqual({ label: '记账流水', total: 2, existing: 1 })
    expect(rows.find((r) => r.label === '日记')).toEqual({ label: '日记', total: 1, existing: 0 })
    expect(rows.find((r) => r.label === '固定支出')).toBeUndefined() // 备份里没有的不列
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
