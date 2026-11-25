import { describe, expect, it } from 'vitest'
import type { Entry, Habit, Logs, Task, Tx, WellDay } from '../types'
import { DEFAULT_FINANCE } from './finance'
import { hasNext, homeReviewText, isEmpty, periodLabel, periodOf, review, reviewBody, reviewDate, reviewEntry, reviewTitle, shiftPeriod, startPeriod, type ReviewData } from './review'
import type { TLItem } from './timeline'

const today = '2026-11-25' // 周三
const at = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime()
const task = (p: Partial<Task>): Task => ({ id: 't', title: 'x', notes: '', date: null, someday: false, repeat: 'none', category: null, important: false, status: 'done', closedAt: at('2026-11-18'), createdAt: 1, ...p })
const habit = (p: Partial<Habit>): Habit => ({ id: 'h', name: '跑步', emoji: '🏃', category: null, kind: 'check', target: 1, unit: '', schedule: { type: 'daily' }, start: '2026-11-01', pauses: [], createdAt: 1, ...p })
const tx = (p: Partial<Tx>): Tx => ({ id: 'x', type: 'expense', amount: 1000, currency: 'MYR', original: null, rate: null, category: '餐饮', account: 'cash', toAccount: null, date: '2026-11-18', note: '', billId: null, createdAt: 1, ...p })
const entry = (p: Partial<Entry>): Entry => ({ id: 'e', type: 'diary', date: '2026-11-18', mood: null, title: '', body: '', items: [], photos: [], tags: [], place: '', createdAt: 1, updatedAt: 1, ...p })
const day = (p: Partial<WellDay>): WellDay => ({ mood: null, energy: null, stress: null, sleep: { bed: null, wake: null, quality: null }, exercise: [], symptoms: [], weight: null, note: '', ...p })
const done = (...dates: string[]): Logs => Object.fromEntries(dates.map((d) => [d, { v: 1 }]))
const data = (p: Partial<ReviewData>): ReviewData => ({ tasks: [], habits: [], logs: {}, txs: [], finance: null, entries: [], days: {}, highlights: [], ...p })
const lastWeek = periodOf('week', '2026-11-16')
const nov = periodOf('month', today)

describe('哪一段', () => {
  it('periodOf：周从星期一开始，月、年', () => {
    expect(periodOf('week', today)).toEqual({ kind: 'week', from: '2026-11-23', to: '2026-11-29', key: 'week:2026-11-23' })
    expect(periodOf('month', today)).toEqual({ kind: 'month', from: '2026-11-01', to: '2026-11-30', key: 'month:2026-11' })
    expect(periodOf('month', '2026-02-10').to).toBe('2026-02-28')
    expect(periodOf('year', today)).toEqual({ kind: 'year', from: '2026-01-01', to: '2026-12-31', key: 'year:2026' })
  })

  it('一开始看哪一段：周一到周三看上周，月初 7 天看上个月，1 月 1–7 号看去年', () => {
    expect(startPeriod('week', '2026-11-23').from).toBe('2026-11-16')
    expect(startPeriod('week', today).from).toBe('2026-11-16')
    expect(startPeriod('week', '2026-11-26').from).toBe('2026-11-23')
    expect(startPeriod('week', '2026-11-29').from).toBe('2026-11-23')
    expect(startPeriod('month', '2026-11-07').key).toBe('month:2026-10')
    expect(startPeriod('month', '2026-11-08').key).toBe('month:2026-11')
    expect(startPeriod('year', '2027-01-07').key).toBe('year:2026')
    expect(startPeriod('year', '2027-01-08').key).toBe('year:2027')
  })

  it('上一段、下一段；跨年也对；下一段还没开始就不能往后', () => {
    const w = periodOf('week', '2026-01-01')
    expect(w).toMatchObject({ from: '2025-12-29', to: '2026-01-04' })
    expect(shiftPeriod(w, -1)).toMatchObject({ from: '2025-12-22', to: '2025-12-28' })
    expect(shiftPeriod(periodOf('month', '2026-01-15'), -1).key).toBe('month:2025-12')
    expect(shiftPeriod(periodOf('year', today), 1).key).toBe('year:2027')
    expect(hasNext(periodOf('week', today), today)).toBe(false)
    expect(hasNext(lastWeek, today)).toBe(true)
    expect(hasNext(shiftPeriod(nov, -1), today)).toBe(true)
  })

  it('标签：同一年省略年份，跨月写两个月，别的年写年份', () => {
    expect(periodLabel(lastWeek, today)).toBe('11月16日 – 22日')
    expect(periodLabel(periodOf('week', '2026-11-30'), today)).toBe('11月30日 – 12月6日')
    expect(periodLabel(periodOf('week', '2026-01-01'), today)).toBe('2025年12月29日 – 2026年1月4日')
    expect(periodLabel(periodOf('week', '2025-03-05'), today)).toBe('2025年3月3日 – 9日')
    expect(periodLabel(nov, today)).toBe('2026年11月')
    expect(periodLabel(periodOf('year', today), today)).toBe('2026年')
  })

  it('反思日记：标题、日期（还没过完是今天）、内文先放三个问题', () => {
    expect(reviewTitle(lastWeek, today)).toBe('11月16日 – 22日 一周回顾')
    expect(reviewTitle(nov, today)).toBe('2026年11月回顾')
    expect(reviewTitle(periodOf('year', today), today)).toBe('2026年回顾')
    expect(reviewDate(lastWeek, today)).toBe('2026-11-22')
    expect(reviewDate(nov, today)).toBe(today)
    expect(reviewBody()).toBe('做得好的事：\n\n遇到的困难：\n\n接下来最想做好的一件事：\n')
  })

  it('找回同一篇：同一段的用最后改的，别的段不算', () => {
    const list = [entry({ id: 'a', review: lastWeek.key, updatedAt: 5 }), entry({ id: 'b', review: lastWeek.key, updatedAt: 9 }), entry({ id: 'c', review: nov.key, updatedAt: 20 })]
    expect(reviewEntry(list, lastWeek)?.id).toBe('b')
    expect(reviewEntry(list, periodOf('year', today))).toBeNull()
  })
})

describe('回顾的数字', () => {
  it('完成任务：完成时间在这段（当地日期），包括归档的；取消的不算', () => {
    const r = review(lastWeek, data({
      tasks: [task({ id: 'a' }), task({ id: 'b', archived: true, closedAt: at('2026-11-16', 0) }), task({ id: 'c', status: 'cancelled' }), task({ id: 'd', closedAt: at('2026-11-23', 0) }), task({ id: 'e', status: 'open', closedAt: null })],
    }), today)
    expect(r.tasks.map((t) => t.id)).toEqual(['b', 'a'])
  })

  it('习惯：按天的写几天，每周几次的在周回顾写几次、在月回顾写几周，换过的写百分比；没有该做的天不放', () => {
    const daily = habit({ id: 'd' })
    const weekly = habit({ id: 'w', schedule: { type: 'weekly', times: 3 } })
    const later = habit({ id: 'later', start: '2026-12-01' })
    const switched = habit({ id: 's', schedule: { type: 'weekly', times: 3 }, past: { '2026-11-15': { schedule: { type: 'daily' }, target: 1 } } })
    const logs = {
      d: done('2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21'),
      w: done('2026-11-02', '2026-11-03', '2026-11-04', '2026-11-09', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-23', '2026-11-24'),
      s: done('2026-11-02', '2026-11-16', '2026-11-17', '2026-11-18'),
    }
    const week = review(lastWeek, data({ habits: [daily, weekly, later], logs }), today)
    expect(week.habits.map((x) => [x.habit.id, x.text, x.done])).toEqual([['d', '6/7 天', false], ['w', '3 次', true]])
    // ✓ 看那一周的安排：上周还是每天、这周才改成每周几次的，上周按天写，不算「每周达标」
    const changed = habit({ id: 'c', schedule: { type: 'weekly', times: 3 }, past: { '2026-11-22': { schedule: { type: 'daily' }, target: 1 } } })
    const daysDone = done('2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22')
    expect(review(lastWeek, data({ habits: [changed], logs: { c: daysDone } }), today).habits.map((x) => [x.text, x.done, x.weekly])).toEqual([['7/7 天', true, false]])
    expect(week.habits.map((x) => x.weekly)).toEqual([false, true])
    // 做得比目标多：写做了几次，不写「4/3」
    const more = review(lastWeek, data({ habits: [weekly], logs: { w: { ...logs.w, ...done('2026-11-19') } } }), today)
    expect(more.habits[0].text).toBe('4 次')
    const now = review(periodOf('week', today), data({ habits: [weekly], logs }), today)
    expect(now.habits.map((x) => [x.text, x.done])).toEqual([['2/3 次', false]])
    const month = review(nov, data({ habits: [weekly, switched], logs }), today)
    expect(month.habits.map((x) => x.text)).toEqual(['2/3 周', '13%'])
  })

  it('花费：支出减退款、花最多的 3 类；月回顾用那个月的预算算用了几 %', () => {
    const txs = [tx({ amount: 30000 }), tx({ amount: 5000, category: '交通' }), tx({ type: 'refund', amount: 2000 }), tx({ amount: 1000, category: '购物' }), tx({ amount: 500, category: '其他' }), tx({ type: 'income', amount: 9000 })]
    const finance = { ...DEFAULT_FINANCE, budget: { total: 10000, byCategory: {} }, pastBudgets: { '2026-11': { total: 100000, byCategory: {} } } }
    const w = review(lastWeek, data({ txs, finance }), today)
    expect([w.spend, w.income, w.budgetPct]).toEqual([34500, 9000, null])
    expect(w.top).toEqual([{ category: '餐饮', spent: 28000 }, { category: '交通', spent: 5000 }, { category: '购物', spent: 1000 }])
    expect(review(nov, data({ txs, finance }), today).budgetPct).toBe(35)
    expect(review(nov, data({ txs: [], finance }), today).budgetPct).toBeNull()
  })

  it('心情：周回顾一排 7 天，月回顾每种心情几天；日记篇数', () => {
    const entries = [entry({ mood: 1 }), entry({ id: 'b', date: '2026-11-20' }), entry({ id: 'c', date: '2026-11-10', mood: 4 })]
    const days = { '2026-11-16': day({ mood: 2 }), '2026-11-18': day({ mood: 3 }) }
    const w = review(lastWeek, data({ entries, days }), today)
    expect(w.journal.count).toBe(2)
    expect(w.journal.week).toEqual([2, null, 3, null, null, null, null])
    const m = review(nov, data({ entries, days }), today)
    expect(m.journal.week).toBeNull()
    expect(m.journal.moods).toEqual([{ mood: 2, days: 1 }, { mood: 3, days: 1 }, { mood: 4, days: 1 }])
  })

  it('身体：运动次数和时长、平均睡多久（两个时间都有才算）、体重要两天才写变化', () => {
    const days = {
      '2026-11-16': day({ exercise: [{ id: 'a', kind: '跑步', minutes: 30, note: '' }], sleep: { bed: '23:00', wake: '07:00', quality: null }, weight: 60.4 }),
      '2026-11-18': day({ exercise: [{ id: 'b', kind: '瑜伽', minutes: 45, note: '' }, { id: 'c', kind: '走路', minutes: 60, note: '' }], sleep: { bed: '00:00', wake: '07:00', quality: null } }),
      '2026-11-20': day({ sleep: { bed: '23:30', wake: null, quality: null }, weight: 60 }),
      '2026-11-25': day({ weight: 59 }),
    }
    expect(review(lastWeek, data({ days }), today).body).toEqual({ times: 3, minutes: 135, sleep: 450, weight: { from: 60.4, to: 60 } })
    expect(review(periodOf('week', today), data({ days }), today).body.weight).toBeNull()
  })

  it('好事：这段时间里完成的（不放日记和事件），按日期先后', () => {
    const tl = (date: string, key: string): TLItem => ({ key, kind: 'goal', date, emoji: '🎯', title: key, sub: '', photo: null, go: { page: 'goals', target: {} } })
    const diary = { ...tl('2026-11-17', 'diary'), kind: 'journal' as const }
    const trip = { ...tl('2026-11-18', 'trip'), kind: 'event' as const }
    const r = review(lastWeek, data({ highlights: [tl('2026-11-20', 'b'), tl('2026-11-24', 'x'), tl('2026-11-16', 'a'), diary, trip] }), today)
    expect(r.highlights.map((x) => x.key)).toEqual(['a', 'b'])
  })

  it('没有资料就是空的；首页那一行的小字', () => {
    const empty = review(lastWeek, data({}), today)
    expect(isEmpty(empty)).toBe(true)
    expect(homeReviewText(empty)).toBe('看看这一段')
    const r = review(lastWeek, data({ tasks: [task({})], txs: [tx({ amount: 41200 })] }), today)
    expect(isEmpty(r)).toBe(false)
    expect(homeReviewText(r)).toBe('完成 1 件 · 支出 RM 412.00')
    expect(homeReviewText(review(lastWeek, data({ txs: [tx({ amount: 500 })] }), today))).toBe('支出 RM 5.00')
  })
})
