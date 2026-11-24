import { describe, expect, it } from 'vitest'
import type { CalEvent, Entry, Goal, Habit, Task, Tx, WellDay } from '../types'
import type { CalData } from './calendar'
import { bodyToday, brief, habitsToday, mealsToday, lookBack, monthStats, nextDays, todayCalendar, todaySpend, todayTasks, topGoals } from './overview'

const today = '2026-11-24'
const task = (p: Partial<Task>): Task => ({ id: 't', title: 'x', notes: '', date: today, someday: false, repeat: 'none', category: null, important: false, status: 'open', closedAt: null, createdAt: 1, ...p })
const tx = (p: Partial<Tx>): Tx => ({ id: 'x', type: 'expense', amount: 1000, currency: 'MYR', original: null, rate: null, category: null, account: 'cash', toAccount: null, date: today, note: '', billId: null, createdAt: 1, ...p })
const entry = (p: Partial<Entry>): Entry => ({ id: 'e', type: 'diary', date: today, mood: null, title: '', body: '', items: [], photos: [], tags: [], place: '', createdAt: 1, updatedAt: 1, ...p })
const day = (p: Partial<WellDay>): WellDay => ({ mood: null, energy: null, stress: null, sleep: { bed: null, wake: null, quality: null }, exercise: [], symptoms: [], weight: null, note: '', ...p })
const habit = (p: Partial<Habit>): Habit => ({ id: 'h', name: '喝水', emoji: '💧', category: null, kind: 'check', target: 1, unit: '', schedule: { type: 'daily' }, start: '2026-11-01', pauses: [], createdAt: 1, ...p })
const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'ev', title: '事', emoji: '📅', note: '', start: today, end: today, time: null, endTime: null, repeat: 'none', until: null, skips: [], createdAt: 1, updatedAt: 1, ...p })
const data = (p: Partial<CalData>): CalData => ({ today, events: [], tasks: [], bills: [], txs: [], savings: [], goals: [], entries: [], days: {}, habits: [], logs: {}, folders: [], items: [], meals: [], recipes: [], ...p })

describe('today', () => {
  it('todayTasks: today first (important first), then overdue; up to 3', () => {
    const r = todayTasks([
      task({ id: 'a', title: 'a' }),
      task({ id: 'b', title: 'b', important: true }),
      task({ id: 'o', title: 'o', date: '2026-11-20', important: true }),
      task({ id: 'p', title: 'p', date: '2026-11-21' }),
      task({ id: 'f', title: 'f', date: '2026-11-30' }),
      task({ id: 'd', title: 'd', status: 'done' }),
    ], today)
    expect(r.list.map((x) => [x.task.id, x.tag])).toEqual([['b', '重要'], ['a', ''], ['o', '重要 · 过期']])
    expect(r.more).toBe(1)
  })
  it('todaySpend counts refunds and never goes below 0', () => {
    expect(todaySpend([tx({ amount: 2350 }), tx({ type: 'refund', amount: 350 }), tx({ type: 'income', amount: 9999 }), tx({ date: '2026-11-23', amount: 500 })], today)).toBe(2000)
    expect(todaySpend([tx({ type: 'refund', amount: 500 })], today)).toBe(0)
  })
  it('habitsToday lists what is left, not skipped ones', () => {
    const r = habitsToday([habit({ id: 'a', emoji: '💧' }), habit({ id: 'b', emoji: '🏃' }), habit({ id: 'c', emoji: '🧘' })], { a: { [today]: { v: 1 } }, c: { [today]: { v: 0, skip: true } } }, today)
    expect(r).toEqual({ done: 1, total: 2, left: ['🏃'] })
    expect(habitsToday([], {}, today)).toBeNull()
  })
  it('bodyToday', () => {
    expect(bodyToday({ [today]: day({ mood: 1, sleep: { bed: '23:00', wake: '06:20', quality: null } }) }, [], today)).toMatch(/心情很好 · 睡 7 小时 20 分$/)
    expect(bodyToday({ [today]: day({ sleep: { bed: '23:00', wake: '07:00', quality: null } }) }, [], today)).toBe('🌙 睡 8 小时 0 分')
    expect(bodyToday({}, [entry({ mood: 2 })], today)).toMatch(/心情不错$/)
    expect(bodyToday({}, [], today)).toBeNull()
  })
})

describe('nextDays', () => {
  it('tomorrow to +7, only days with items, multi-day events on their first day', () => {
    const g = nextDays(data({ events: [ev({ id: 'trip', start: '2026-11-27', end: '2026-11-29' }), ev({ id: 'now', start: '2026-11-23', end: '2026-11-26' }), ev({ id: 'far', start: '2026-12-02', end: '2026-12-02' })] }), today)
    expect(g.map((x) => [x.date, x.items.map((i) => i.id)])).toEqual([['2026-11-27', ['trip']]])
  })
  it('no journal, health or habits; up to 4 a day', () => {
    const tasks = ['a', 'b', 'c', 'd', 'e'].map((id) => task({ id, title: id, date: '2026-11-25' }))
    const g = nextDays(data({ tasks, entries: [entry({ date: '2026-11-25', title: '日记' })] }), today)
    expect(g[0].items.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(g[0].more).toBe(1)
  })
})

describe('topGoals', () => {
  const goal = (p: Partial<Goal>) => ({ id: 'g', title: 'g', emoji: '🎯', level: 'life', period: null, due: null, status: 'doing', ...p }) as Goal
  it('doing only, due soonest first, no due last, max 3', () => {
    const r = topGoals([goal({ id: 'n' }), goal({ id: 'late', due: '2027-01-01' }), goal({ id: 'soon', due: '2026-12-01' }), goal({ id: 'p', status: 'paused', due: '2026-11-25' }), goal({ id: 'y', level: 'year', period: '2026' })])
    expect(r.map((g) => g.id)).toEqual(['soon', 'y', 'late'])
  })
})

describe('monthStats', () => {
  const base = { today, txs: [], budget: null, tasks: [], habits: [], logs: {}, entries: [], days: {} }
  it('nothing → no cells', () => {
    expect(monthStats(base)).toEqual([])
  })
  it('spend with budget, income', () => {
    const s = monthStats({ ...base, txs: [tx({ amount: 6200 }), tx({ type: 'income', amount: 500000, date: '2026-11-01' }), tx({ amount: 999, date: '2026-10-31' })], budget: 10000 })
    expect(s.map((x) => [x.key, x.value, x.sub])).toEqual([['spend', 'RM 62.00', '预算用了 62%'], ['income', 'RM 5,000.00', '']])
  })
  it('tasks by local month of closedAt', () => {
    const s = monthStats({ ...base, tasks: [task({ status: 'done', closedAt: new Date(2026, 10, 1, 0, 10).getTime() }), task({ id: 'o', status: 'done', closedAt: new Date(2026, 9, 31, 23, 50).getTime() })] })
    expect(s).toEqual([expect.objectContaining({ key: 'tasks', value: '1 件', page: 'tasks' })])
  })
  it('habits average skips the ones with no rate; journal; exercise', () => {
    const s = monthStats({
      ...base,
      habits: [habit({ id: 'a' }), habit({ id: 'b', start: '2026-12-01' })],
      logs: { a: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, { v: i % 2 }])) },
      entries: [entry({}), entry({ id: 'f', date: '2026-10-01' })],
      days: { [today]: day({ exercise: [{ id: 'x', kind: '跑步', minutes: 30, note: '' }, { id: 'y', kind: '瑜伽', minutes: 40, note: '' }] }) },
    })
    expect(s.map((x) => [x.key, x.value, x.sub])).toEqual([['habits', '50%', ''], ['journal', '1 篇', ''], ['exercise', '2 次', '共 1 小时 10 分']])
  })
})

describe('lookBack', () => {
  it('up to 3, title falls back to the first line', () => {
    const r = lookBack([1, 2, 3, 4].map((n) => entry({ id: `e${n}`, date: `${2026 - n}-11-24`, body: `第${n}篇\n更多` })), today)
    expect(r.map((x) => [x.year, x.title])).toEqual([['2025', '第1篇'], ['2024', '第2篇'], ['2023', '第3篇']])
  })
})

describe('brief', () => {
  it('events with time and days; other sources with their small text', () => {
    const items = nextDays(data({ events: [ev({ id: 'a', title: '牙医', emoji: '🦷', start: '2026-11-25', end: '2026-11-25', time: '10:00', endTime: '11:00' }), ev({ id: 'b', title: '旅行', emoji: '🏖️', start: '2026-11-26', end: '2026-11-28' })], tasks: [task({ title: '交房租', date: '2026-11-25', important: true })] }), today)
    expect(items.flatMap((g) => g.items.map(brief))).toEqual(['✅ 交房租 · 重要', '10:00 🦷 牙医', '🏖️ 旅行 · 3 天'])
  })
})

describe('todayCalendar', () => {
  it('only today, no tasks; multi-day says which day; up to 4', () => {
    const d = data({
      events: [
        ev({ id: 'trip', title: '旅行', start: '2026-11-23', end: '2026-11-25' }),
        ev({ id: 'a', title: '牙医', time: '10:00', endTime: '11:00' }),
        ev({ id: 'z', title: '明天的', start: '2026-11-25', end: '2026-11-25' }),
      ],
      tasks: [task({ title: '交报告' })],
    })
    const r = todayCalendar(d, today)
    expect(r.items.map(brief)).toEqual(['📅 旅行 · 第 2 天', '10:00 📅 牙医'])
    expect(r.more).toBe(0)
    const many = todayCalendar(data({ events: ['a', 'b', 'c', 'd', 'e'].map((id) => ev({ id, title: id })) }), today)
    expect([many.items.length, many.more]).toEqual([4, 1])
  })
})

describe('monthStats edge cases', () => {
  it('no 0% cells, no 0% budget note, nothing for data not loaded yet', () => {
    expect(monthStats({ today, budget: null, habits: [habit({})], logs: {} })).toEqual([])
    expect(monthStats({ today, budget: 100000, txs: [tx({ amount: 400 })] })[0].sub).toBe('')
    expect(monthStats({ today, budget: null, habits: [habit({})] })).toEqual([])
  })
})

describe('lookBack titles', () => {
  it('gratitude entries use their first line', () => {
    expect(lookBack([entry({ date: '2025-11-24', type: 'gratitude', items: ['', '家人健康', ''] })], today)[0].title).toBe('家人健康')
  })
})

describe('mealsToday', () => {
  it('slot order with names; none → null', () => {
    const m = (p: object) => ({ id: 'm', date: today, slot: 'dinner', recipeId: null, title: '外面吃', emoji: '🥡', servings: 1, note: '', status: 'planned', cookedId: null, createdAt: 1, ...p }) as never
    expect(mealsToday([m({}), m({ id: 'l', slot: 'lunch', title: '剩菜' })], [], today)).toBe('午餐 剩菜 · 晚餐 外面吃')
    expect(mealsToday([], [], today)).toBeNull()
  })
})
