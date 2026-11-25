import { describe, expect, it } from 'vitest'
import type { CalEvent, Entry, Folder, Goal, Item, Recipe, SavingGoal } from '../types'
import { blankRecipe } from './recipes'
import { byMonth, timeline, type TLData } from './timeline'

const today = '2026-11-25'
const entry = (p: Partial<Entry>): Entry => ({ id: 'e', type: 'diary', date: '2026-11-22', mood: null, title: '', body: '', items: [], photos: [], tags: [], place: '', createdAt: 1, updatedAt: 1, ...p })
const goal = (p: Partial<Goal>): Goal => ({
  id: 'g', title: '跑完半马', emoji: '🏃', note: '', level: 'year', period: '2026', due: null, status: 'doing', progress: { type: 'milestones' }, milestones: {}, log: [], createdAt: 1, updatedAt: 1, ...p,
})
const folder: Folder = { id: 'f', name: '书单', emoji: '📚', statuses: ['想读', '在读', '读完'], fields: [], layout: 'list', hidden: false, createdAt: 1 }
const item = (p: Partial<Item>): Item => ({
  id: 'i', folderId: 'f', title: '被讨厌的勇气', status: '读完', values: {}, photos: [], link: '', tags: [], note: '', rating: 4, review: '', notes: [], doneAt: '2026-11-18', createdAt: 1, updatedAt: 1, ...p,
})
const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'ev', title: '槟城', emoji: '✈️', note: '', start: '2026-11-08', end: '2026-11-08', time: null, endTime: null, repeat: 'none', until: null, skips: [], createdAt: 1, updatedAt: 1, ...p })
const recipe = (p: Partial<Recipe>): Recipe => ({ ...blankRecipe(), id: 'r', name: '番茄牛腩', emoji: '🍲', createdAt: 1, ...p })
const saving = (p: Partial<SavingGoal>): SavingGoal => ({ id: 's', name: '旅行基金', emoji: '💰', target: 300000, deadline: null, moves: [], createdAt: 1, ...p })
const data = (p: Partial<TLData>): TLData => ({ entries: [], goals: [], folders: [folder], items: [], events: [], recipes: [], savings: [], ...p })
const only = (p: Partial<TLData>) => timeline(data(p), today)

describe('timeline', () => {
  it('日记：心情 emoji（没有用 📖）、标题、类型和地点、第一张照片，点了打开那篇', () => {
    const [a] = only({ entries: [entry({ mood: 2, title: '和妈妈去吃 dim sum', place: '茨厂街', photos: [{ id: 'p1', bytes: 1 }, { id: 'p2', bytes: 1 }] })] })
    expect(a).toMatchObject({ kind: 'journal', date: '2026-11-22', emoji: '🌤️', title: '和妈妈去吃 dim sum', sub: '日记 · 茨厂街', photo: 'p1', go: { page: 'journal', target: { id: 'e' } } })
    const [b] = only({ entries: [entry({ type: 'note', body: '第一行\n第二行' })] })
    expect(b).toMatchObject({ emoji: '📖', title: '第一行', sub: '随手记', photo: null })
  })

  it('目标：完成那天才放，取消的不放；里程碑按完成日期，小字是目标', () => {
    const done = goal({ status: 'done', log: [{ id: 'l', date: '2026-10-12', kind: 'status', value: null, status: 'done', note: '' }] })
    const cancelled = goal({ id: 'g2', status: 'cancelled', log: [{ id: 'l', date: '2026-10-13', kind: 'status', value: null, status: 'cancelled', note: '' }] })
    const ms = goal({ id: 'g3', milestones: { m1: { text: '报名 5K', done: true, doneAt: '2026-11-20', order: 0 }, m2: { text: '跑 10K', done: false, doneAt: null, order: 1 } } })
    const list = only({ goals: [done, cancelled, ms] })
    expect(list.map((x) => x.title)).toEqual(['完成里程碑「报名 5K」', '完成目标「跑完半马」'])
    expect(list[0]).toMatchObject({ kind: 'goal', date: '2026-11-20', emoji: '🏃', sub: '跑完半马', go: { page: 'goals', target: { id: 'g3' } } })
    expect(list[1]).toMatchObject({ date: '2026-10-12', go: { page: 'goals', target: { id: 'g' } } })
  })

  it('收藏：到了最后一个状态才放，小字是收藏夹和星星', () => {
    const list = only({ items: [item({ photos: [{ id: 'c1', bytes: 1 }] }), item({ id: 'i2', status: '在读', doneAt: null }), item({ id: 'i3', status: '在读', doneAt: '2026-11-01' })] })
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'collection', date: '2026-11-18', emoji: '📚', title: '被讨厌的勇气', sub: '书单 · ★★★★', photo: 'c1', go: { page: 'collections', target: { folderId: 'f', id: 'i' } } })
    expect(only({ items: [item({ rating: null })] })[0].sub).toBe('书单')
    expect(only({ items: [item({ folderId: 'gone' })] })).toEqual([])
  })

  it('事件：只放不重复、已经开始的；跨日写几号到几号', () => {
    const list = only({ events: [ev({ end: '2026-11-10' }), ev({ id: 'w', repeat: 'weekly' }), ev({ id: 'later', start: '2026-12-01', end: '2026-12-01' }), ev({ id: 'x', title: '回老家', start: '2026-01-30', end: '2026-02-02' })] })
    expect(list.map((x) => x.sub)).toEqual(['日历 · 8–10 日', '日历 · 1月30日 – 2月2日'])
    expect(list[0]).toMatchObject({ kind: 'event', date: '2026-11-08', emoji: '✈️', title: '槟城', go: { page: 'calendar', target: { date: '2026-11-08', id: 'ev' } } })
    expect(only({ events: [ev({})] })[0].sub).toBe('日历')
  })

  it('食谱：第一次煮的那天', () => {
    const r = recipe({ photos: [{ id: 'cover', bytes: 1 }], cooked: [{ id: 'c2', date: '2026-11-20', rating: null, note: '', entryId: null }, { id: 'c1', date: '2026-11-15', rating: null, note: '', entryId: null }] })
    expect(only({ recipes: [r, recipe({ id: 'r2' })] })).toEqual([
      { key: 'recipe:r', kind: 'recipe', date: '2026-11-15', emoji: '🍲', title: '第一次煮 番茄牛腩', sub: '食谱', photo: 'cover', go: { page: 'recipes', target: { id: 'r' } } },
    ])
  })

  it('存钱：累计第一次够目标的那天；后来取出也照样算', () => {
    const s = saving({ moves: [{ date: '2026-10-31', amount: 100000, note: '' }, { date: '2026-09-01', amount: 200000, note: '' }, { date: '2026-11-05', amount: -50000, note: '' }] })
    expect(only({ savings: [s, saving({ id: 's2', moves: [{ date: '2026-10-01', amount: 1000, note: '' }] })] })).toEqual([
      { key: 'saving:s', kind: 'saving', date: '2026-10-31', emoji: '💰', title: '存够了「旅行基金」', sub: 'RM 3,000.00', photo: null, go: { page: 'finance', target: { tab: 'savings', id: 's' } } },
    ])
  })

  it('不放今天以后的；新的在前，同一天按 日记 目标 收藏 事件 食谱 存钱', () => {
    const list = only({
      entries: [entry({ date: '2026-11-26' }), entry({ id: 'e2', date: '2026-11-08' })],
      events: [ev({})],
      items: [item({ doneAt: '2026-11-08' })],
      goals: [goal({ milestones: { m: { text: '报名', done: true, doneAt: '2026-11-30', order: 0 } } })],
    })
    expect(list.map((x) => x.kind)).toEqual(['journal', 'collection', 'event'])
  })

  it('按月分组：每年第一组写年份', () => {
    const list = only({ entries: [entry({ id: 'a', date: '2026-11-22' }), entry({ id: 'b', date: '2026-11-02' }), entry({ id: 'c', date: '2026-10-05' }), entry({ id: 'd', date: '2025-12-31' })] })
    expect(byMonth(list).map((g) => [g.title, g.items.length])).toEqual([['2026 · 11 月', 2], ['10 月', 1], ['2025 · 12 月', 1]])
  })
})
