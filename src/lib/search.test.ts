import { describe, expect, it } from 'vitest'
import type { CalEvent, Entry, Folder, Goal, GroceryList, Habit, Item, Recipe, Task, Tx, WellDay } from '../types'
import { markRanges, search, snippet, terms, type SearchData } from './search'

const TODAY = '2026-11-25'
const task = (p: Partial<Task>): Task => ({ id: 't', title: '', notes: '', date: null, someday: false, repeat: 'none', category: null, important: false, status: 'open', closedAt: null, createdAt: 1, ...p })
const entry = (p: Partial<Entry>): Entry => ({ id: 'j', type: 'diary', date: '2026-11-20', mood: null, title: '', body: '', items: [], photos: [], tags: [], place: '', createdAt: 1, updatedAt: 1, ...p })
const recipe = (p: Partial<Recipe>): Recipe => ({ id: 'r', name: '', emoji: '🍳', photos: [], category: null, tags: [], servings: 1, prep: null, cook: null, difficulty: null, ingredients: [], steps: [], equipment: '', note: '', source: '', status: 'try', rating: null, kcal: null, cooked: [], createdAt: 1, updatedAt: 1, ...p })
const tx = (p: Partial<Tx>): Tx => ({ id: 'x', type: 'expense', amount: 0, currency: 'MYR', original: null, rate: null, category: null, account: 'cash', toAccount: null, date: '2026-11-18', note: '', billId: null, createdAt: 1, ...p })
const empty: SearchData = { goals: [], tasks: [], events: [], habits: [], txs: [], bills: [], savings: [], financeSettings: null, entries: [], days: {}, folders: [], items: [], recipes: [], grocery: [] }
const run = (q: string, d: Partial<SearchData>) => search(q, { ...empty, ...d }, TODAY)
const titles = (q: string, d: Partial<SearchData>) => run(q, d).groups.flatMap((g) => g.hits.map((h) => h.title))

describe('terms', () => {
  it('全半形一样、不分大小写、空格隔开', () => {
    expect(terms('  ＡＢＣ  Roti ')).toEqual(['abc', 'roti'])
    expect(terms('   ')).toEqual([])
  })
})

describe('search', () => {
  it('几个词都要出现才算', () => {
    const recipes = [recipe({ id: 'a', name: '一锅煮鸡汤' }), recipe({ id: 'b', name: '鸡饭' })]
    expect(titles('鸡 汤', { recipes })).toEqual(['一锅煮鸡汤'])
  })
  it('不分大小写和全半形', () => {
    expect(titles('ROTI', { recipes: [recipe({ name: 'roti canai' })] })).toEqual(['roti canai'])
    expect(titles('ＡＢＣ', { recipes: [recipe({ name: 'abc soup' })] })).toEqual(['abc soup'])
  })
  it('空的、只有空格、没东西比对到：没有结果', () => {
    const d = { recipes: [recipe({ name: '鸡汤' })], tasks: [task({ title: '买菜' })] }
    expect(run('', d).groups).toEqual([])
    expect(run('   ', d).groups).toEqual([])
    expect(run('！？', d).groups).toEqual([])
    expect(run('这是一个比所有栏位都长很多很多的搜索文字', d).groups).toEqual([])
  })

  it('每个模块搜的栏位', () => {
    const folders: Folder[] = [{ id: 'f', name: '想看的书', emoji: '📚', statuses: [], fields: [{ id: 'au', name: '作者', type: 'text' }], layout: 'list', hidden: false, createdAt: 1 }]
    const items = [{ id: 'i', folderId: 'f', title: '小王子', status: null, values: { au: '圣埃克苏佩里' }, photos: [], link: '', tags: [], note: '', rating: null, review: '', notes: [], doneAt: null, createdAt: 1, updatedAt: 1 }] as Item[]
    const grocery: GroceryList[] = [{ id: 'g', name: '这周', emoji: '🛒', items: { a: { name: '鸡腿', amounts: [], category: '', note: '', price: null, checked: false, from: [], order: 0 } }, createdAt: 1, updatedAt: 1 }]
    const days = { '2026-11-02': { note: '下午头痛' } as WellDay }
    const goals = [{ id: 'g1', title: '跑半马', emoji: '🏃', note: '', milestones: { m: { text: '跑完 10 公里', done: false, doneAt: null, order: 0 } }, status: 'doing', due: null, level: 'year', period: '2026' } as unknown as Goal]
    const events = [{ id: 'e', title: '开会', emoji: '📅', note: '带合约', start: '2026-11-26', end: '2026-11-26', time: '09:30' } as CalEvent]
    const habits = [{ id: 'h', name: '喝水', emoji: '💧' } as Habit]
    expect(titles('牛奶', { tasks: [task({ title: '买东西', notes: '牛奶和蛋' })] })).toEqual(['买东西'])
    expect(titles('邻居', { entries: [entry({ title: '感恩', items: ['邻居送汤'] })] })).toEqual(['11月20日 · 感恩'])
    expect(titles('旅行', { entries: [entry({ title: '一天', tags: ['旅行'] })] })).toEqual(['11月20日 · 一天'])
    expect(titles('金马伦', { entries: [entry({ title: '一天', place: '金马伦' })] })).toEqual(['11月20日 · 一天'])
    expect(titles('圣埃克', { folders, items })).toEqual(['小王子'])
    expect(titles('姜', { recipes: [recipe({ name: '鸡汤', ingredients: [{ id: '1', name: '姜', qty: null, unit: '', note: '', alt: '' }] })] })).toEqual(['鸡汤'])
    expect(titles('鸡腿', { grocery })).toEqual(['这周'])
    expect(titles('头痛', { days })).toEqual(['11月2日'])
    expect(titles('10 公里', { goals })).toEqual(['跑半马'])
    expect(titles('合约', { events })).toEqual(['开会'])
    expect(titles('喝水', { habits })).toEqual(['喝水'])
    expect(titles('12.5', { txs: [tx({ amount: 1250, category: '餐饮' }), tx({ id: 'y', amount: 3000 })] })).toEqual(['11月18日 · RM 12.50'])
  })

  it('点了去哪里', () => {
    const d: Partial<SearchData> = {
      events: [{ id: 'e', title: '开会', emoji: '📅', note: '', start: '2026-11-26', end: '2026-11-26', time: null } as CalEvent],
      habits: [{ id: 'h', name: '开会练习', emoji: '🗣️' } as Habit],
      bills: [{ id: 'b', name: '开会室租金', emoji: '🏢', amount: 100 } as never],
      savings: [{ id: 's', name: '开会基金', emoji: '💼' } as never],
      grocery: [{ id: 'g', name: '开会零食', emoji: '🛒', items: {}, createdAt: 1, updatedAt: 1 }],
      days: { '2026-11-02': { note: '开会很累' } as WellDay },
    }
    const go = Object.fromEntries(run('开会', d).groups.flatMap((g) => g.hits.map((h) => [h.title, h.go])))
    expect(go['开会']).toEqual({ page: 'calendar', target: { date: '2026-11-26', id: 'e' } })
    expect(go['开会练习']).toEqual({ page: 'habits', target: { id: 'h' } })
    expect(go['开会室租金']).toEqual({ page: 'finance', target: { editBill: 'b' } })
    expect(go['开会基金']).toEqual({ page: 'finance', target: { tab: 'savings', id: 's' } })
    expect(go['开会零食']).toEqual({ page: 'recipes', target: { tab: 'grocery', id: 'g' } })
    expect(go['11月2日']).toEqual({ page: 'wellness', target: { date: '2026-11-02' } })
  })

  it('删掉的不搜；归档的任务要搜', () => {
    const tasks = [task({ id: 'a', title: '买鸡蛋', status: 'done', closedAt: new Date(2025, 2, 8).getTime(), archived: true }), { ...task({ id: 'b', title: '鸡蛋糕' }), deletedAt: 5 } as Task]
    const [g] = run('鸡蛋', { tasks }).groups
    expect(g.hits.map((h) => [h.title, h.sub])).toEqual([['买鸡蛋', '已完成 · 2025年3月8日']])
  })

  it('比对到的不在标题时，小字是那一段', () => {
    const body = '今天下午和妈妈一起去吃了那家开了三十年的鸡饭，还是一样好吃，下次再来'
    const [g] = run('鸡饭', { entries: [entry({ title: '出门', body })] }).groups
    expect(g.hits[0].sub).toBe('…起去吃了那家开了三十年的鸡饭，还是一样好吃，下次再来')
  })

  it('排序：没做的任务在前；有日期的新的在前；组的顺序和模块一样', () => {
    const tasks = [task({ id: 'a', title: '鸡 旧', status: 'done', closedAt: 5 }), task({ id: 'b', title: '鸡 新' })]
    const entries = [entry({ id: '1', title: '鸡 早', date: '2026-01-01' }), entry({ id: '2', title: '鸡 晚', date: '2026-11-01' })]
    const recipes = [recipe({ name: '鸡汤' })]
    const groups = run('鸡', { tasks, entries, recipes }).groups
    expect(groups.map((g) => g.module)).toEqual(['tasks', 'journal', 'recipes'])
    expect(groups[0].hits.map((h) => h.title)).toEqual(['鸡 新', '鸡 旧'])
    expect(groups[1].hits.map((h) => h.title)).toEqual(['11月1日 · 鸡 晚', '1月1日 · 鸡 早'])
  })

  it('还没读到的模块写在 loading', () => {
    expect(run('鸡', { txs: null, recipes: null, grocery: null }).loading).toEqual(['记账', '食谱'])
  })
})

describe('snippet', () => {
  it('前后各几个字，截掉的加「…」；换行变空格', () => {
    expect(snippet('鸡汤', '鸡')).toBe('鸡汤')
    expect(snippet('第一行\n第二行有鸡', '鸡', 3)).toBe('…二行有鸡')
  })
})

describe('markRanges', () => {
  it('不分大小写、全半形都标得出来，几个词都标', () => {
    expect(markRanges('ＡＢＣ 汤', ['abc'])).toEqual([[0, 3]])
    expect(markRanges('Roti 和 roti', ['roti'])).toEqual([[0, 4], [7, 11]])
    expect(markRanges('鸡汤鸡饭', ['鸡', '饭'])).toEqual([[0, 1], [2, 3], [3, 4]])
    expect(markRanges('鸡汤', [])).toEqual([])
  })
})
