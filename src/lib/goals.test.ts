import { describe, expect, it } from 'vitest'
import type { Goal } from '../types'
import { actionsFor, dueOf, filterGoals, goalLog, homeGoalText, nextMilestone, periodLabel, progressOf, progressText } from './goals'

const goal = (p: Partial<Goal> = {}): Goal => ({
  id: 'g', title: '目标', emoji: '🎯', note: '', level: 'year', period: '2027', due: null, status: 'doing',
  progress: { type: 'manual', pct: 0 }, milestones: [], log: [], createdAt: 1, updatedAt: 1, ...p,
})
const ms = (done: boolean[]) => done.map((d, i) => ({ id: `m${i}`, text: `第 ${i + 1} 步`, done: d, doneAt: d ? '2026-11-01' : null }))

describe('progressOf', () => {
  it('手动：百分比，超出 0–100 也只算到头', () => {
    expect(progressOf(goal({ progress: { type: 'manual', pct: 60 } }))).toBe(0.6)
    expect(progressOf(goal({ progress: { type: 'manual', pct: 130 } }))).toBe(1)
  })
  it('数字：从起点算，可以往下减；目标等于起点当作 0', () => {
    expect(progressOf(goal({ progress: { type: 'number', start: 72, current: 69.5, target: 65, unit: 'kg' } }))).toBeCloseTo(2.5 / 7)
    expect(progressOf(goal({ progress: { type: 'number', start: 0, current: 4, target: 10, unit: '道' } }))).toBe(0.4)
    expect(progressOf(goal({ progress: { type: 'number', start: 5, current: 5, target: 5, unit: '' } }))).toBe(0)
    expect(progressOf(goal({ progress: { type: 'number', start: 72, current: 74, target: 65, unit: 'kg' } }))).toBe(0)
  })
  it('里程碑：完成几个算几成，没有里程碑当作 0', () => {
    expect(progressOf(goal({ progress: { type: 'milestones' }, milestones: ms([true, true, false, false, false]) }))).toBe(0.4)
    expect(progressOf(goal({ progress: { type: 'milestones' } }))).toBe(0)
  })
})

describe('dueOf / periodLabel', () => {
  it('填了截止日就用它；没填时年度和月度用最后一天，人生没有', () => {
    expect(dueOf(goal({ due: '2027-06-30' }))).toBe('2027-06-30')
    expect(dueOf(goal())).toBe('2027-12-31')
    expect(dueOf(goal({ level: 'month', period: '2027-02' }))).toBe('2027-02-28')
    expect(dueOf(goal({ level: 'life', period: null }))).toBeNull()
  })
  it('层级和期间的文字', () => {
    expect(periodLabel(goal())).toBe('年度 · 2027')
    expect(periodLabel(goal({ level: 'month', period: '2026-12' }))).toBe('月度 · 2026年12月')
    expect(periodLabel(goal({ level: 'life', period: null }))).toBe('人生')
  })
})

describe('filterGoals', () => {
  const list = [
    goal({ id: 'a', due: '2027-03-01', createdAt: 1 }),
    goal({ id: 'b', level: 'life', period: null, status: 'paused', createdAt: 2 }),
    goal({ id: 'c', level: 'month', period: '2026-12', status: 'todo', createdAt: 3 }),
    goal({ id: 'd', status: 'done', updatedAt: 5 }),
    goal({ id: 'e', status: 'cancelled', updatedAt: 9 }),
  ]
  const ids = (f: Parameters<typeof filterGoals>[1]) => filterGoals(list, f).map((g) => g.id)
  it('进行中包括未开始和暂停，按截止日排，没有截止日的在最后', () => {
    expect(ids('open')).toEqual(['c', 'a', 'b'])
  })
  it('人生 / 年度 / 月度只看还没结束的', () => {
    expect(ids('life')).toEqual(['b'])
    expect(ids('year')).toEqual(['a'])
    expect(ids('month')).toEqual(['c'])
  })
  it('已完成包括完成和取消，最近的在前', () => {
    expect(ids('done')).toEqual(['e', 'd'])
  })
})

describe('其他', () => {
  it('下一个没完成的里程碑', () => {
    expect(nextMilestone(goal({ milestones: ms([true, false, false]) }))?.id).toBe('m1')
    expect(nextMilestone(goal({ milestones: ms([true]) }))).toBeNull()
  })
  it('卡片上的进度说明', () => {
    expect(progressText(goal({ progress: { type: 'number', start: 72, current: 69.5, target: 65, unit: 'kg' } }))).toBe('72 → 65 kg，现在 69.5')
    expect(progressText(goal({ progress: { type: 'milestones' }, milestones: ms([true, false]) }))).toBe('里程碑 1 / 2')
    expect(progressText(goal())).toBe('')
  })
  it('每种状态能做的事', () => {
    expect(actionsFor('todo').map(([, s]) => s)).toEqual(['doing', 'done', 'cancelled'])
    expect(actionsFor('paused').map(([l]) => l)).toEqual(['恢复', '完成', '取消'])
    expect(actionsFor('done')).toEqual([['重新打开', 'doing']])
  })
  it('记录：空的栏位填好', () => {
    expect(goalLog('milestone', '2026-11-20', 'l1', { note: '完成里程碑「报名」' })).toEqual({ id: 'l1', date: '2026-11-20', kind: 'milestone', value: null, status: null, note: '完成里程碑「报名」' })
  })
  it('首页格子：进行中几个，一周内到期的说最近几天后', () => {
    const today = '2026-11-24'
    expect(homeGoalText([], today)).toBe('写下一个目标')
    expect(homeGoalText([goal(), goal({ status: 'done' })], today)).toBe('进行中 1 个')
    expect(homeGoalText([goal(), goal({ due: '2026-12-06' }), goal({ due: '2026-11-20' })], today)).toBe('进行中 3 个 · 最近：12 天后')
    expect(homeGoalText([goal({ due: '2026-11-30' })], today)).toBe('进行中 1 个 · 最近：6 天后')
    expect(homeGoalText([goal({ due: today })], today)).toBe('进行中 1 个 · 今天到期')
  })
})
