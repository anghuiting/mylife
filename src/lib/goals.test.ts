import { describe, expect, it } from 'vitest'
import type { Goal, Habit, SavingGoal, Task } from '../types'
import { actionsFor, closedOn, habitRateFor, linkCandidates, linkedProgress, linkedTo, pickableGoals, progressEdit, suggestsFinish, type Links, dueOf, dueOutside, filterGoals, goalLog, homeGoalText, logNewestFirst, milestoneList, nextMilestone, periodLabel, progressOf, progressText, switchPeriod, validPeriod } from './goals'

const goal = (p: Partial<Goal> = {}): Goal => ({
  id: 'g', title: '目标', emoji: '🎯', note: '', level: 'year', period: '2027', due: null, status: 'doing',
  progress: { type: 'manual', pct: 0 }, milestones: {}, log: [], createdAt: 1, updatedAt: 1, ...p,
})
// order 倒着给，确认是按 order 排，不是按放进去的顺序
const ms = (done: boolean[]) => Object.fromEntries(done.map((d, i) => [`m${i}`, { text: `第 ${i + 1} 步`, done: d, doneAt: d ? '2026-11-01' : null, order: 10 - i }]).reverse())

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
    expect(dueOf(goal({ level: 'month', period: '2028-02' }))).toBe('2028-02-29')
    expect(dueOf(goal({ level: 'month', period: '2026-12' }))).toBe('2026-12-31')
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
    goal({ id: 'd', status: 'done', updatedAt: 99, log: [goalLog('status', '2026-11-20', 'l1', { status: 'done', note: '完成 🎉' })] }),
    goal({ id: 'e', status: 'cancelled', updatedAt: 1, log: [goalLog('status', '2026-11-22', 'l2', { status: 'cancelled', note: '取消' })] }),
  ]
  const ids = (f: Parameters<typeof filterGoals>[1]) => filterGoals(list, f).map((g) => g.id)
  it('进行中包括未开始和暂停，按截止日排，没有截止日的在最后', () => {
    expect(ids('open')).toEqual(['c', 'a', 'b'])
  })
  it('截止日一样时先建的在前', () => {
    expect(filterGoals([goal({ id: 'y', createdAt: 9 }), goal({ id: 'x', createdAt: 3 })], 'open').map((g) => g.id)).toEqual(['x', 'y'])
  })
  it('人生 / 年度 / 月度只看还没结束的', () => {
    expect(ids('life')).toEqual(['b'])
    expect(ids('year')).toEqual(['a'])
    expect(ids('month')).toEqual(['c'])
  })
  it('已完成包括完成和取消，最近结束的在前（之后再改备注不会排到前面）', () => {
    expect(ids('done')).toEqual(['e', 'd'])
    expect(closedOn(list[3])).toBe('2026-11-20')
  })
})

describe('其他', () => {
  it('里程碑按 order 排；下一个没完成的', () => {
    expect(milestoneList(goal({ milestones: ms([true, false, false]) })).map((m) => m.id)).toEqual(['m2', 'm1', 'm0'])
    expect(nextMilestone(goal({ milestones: ms([false, false, true]) }))?.id).toBe('m1')
    expect(nextMilestone(goal({ milestones: ms([true]) }))).toBeNull()
  })
  it('期间格式、换层级、截止日不在期间里', () => {
    expect(validPeriod('month', '2026-12')).toBe(true)
    expect(validPeriod('month', '2026-13')).toBe(false)
    expect(validPeriod('year', '202')).toBe(false)
    expect(validPeriod('life', null)).toBe(true)
    expect(switchPeriod('month', '2027', '2026-11-24')).toBe('2027-11')
    expect(switchPeriod('year', '2027-03', '2026-11-24')).toBe('2027')
    expect(switchPeriod('year', null, '2026-11-24')).toBe('2026')
    expect(switchPeriod('life', '2027', '2026-11-24')).toBeNull()
    expect(dueOutside('year', '2027', '2028-01-05')).toBe(true)
    expect(dueOutside('month', '2027-03', '2027-03-15')).toBe(false)
    expect(dueOutside('life', null, '2030-01-01')).toBe(false)
  })
  it('记录新的在前，同一天里后加的在前', () => {
    const log = [goalLog('status', '2026-11-01', 'a', { note: '开始' }), goalLog('progress', '2026-11-03', 'b', { note: '进度 20%' }), goalLog('progress', '2026-11-03', 'c', { note: '进度 30%' })]
    expect(logNewestFirst(goal({ log })).map((l) => l.id)).toEqual(['c', 'b', 'a'])
  })
  it('卡片上的进度说明', () => {
    expect(progressText(goal({ progress: { type: 'number', start: 72, current: 69.5, target: 65, unit: 'kg' } }))).toBe('72 → 65 kg，现在 69.5')
    expect(progressText(goal({ progress: { type: 'milestones' }, milestones: ms([true, false]) }))).toBe('里程碑 1 / 2')
    expect(progressText(goal())).toBe('')
  })
  it('每种状态能做的事，记录写按的那个动作', () => {
    expect(actionsFor('todo').map(([, s]) => s)).toEqual(['doing', 'done', 'cancelled'])
    expect(actionsFor('paused')[0]).toEqual(['恢复', 'doing', '恢复'])
    expect(actionsFor('doing')[0]).toEqual(['暂停', 'paused', '暂停'])
    expect(actionsFor('done')).toEqual([['重新打开', 'doing', '重新打开']])
  })
  it('记录：空的栏位填好', () => {
    expect(goalLog('milestone', '2026-11-20', 'l1', { note: '完成里程碑「报名」' })).toEqual({ id: 'l1', date: '2026-11-20', kind: 'milestone', value: null, status: null, note: '完成里程碑「报名」' })
  })
  it('首页格子：进行中几个，30 天内到期的说最近几天后，过了截止日的不提', () => {
    const today = '2026-11-24'
    expect(homeGoalText([], today)).toBe('写下一个目标')
    expect(homeGoalText([goal(), goal({ status: 'done' })], today)).toBe('进行中 1 个')
    expect(homeGoalText([goal(), goal({ due: '2026-12-06' }), goal({ due: '2026-11-20' })], today)).toBe('进行中 3 个 · 最近：12 天后')
    expect(homeGoalText([goal({ due: '2026-11-30' })], today)).toBe('进行中 1 个 · 最近：6 天后')
    expect(homeGoalText([goal({ due: today })], today)).toBe('进行中 1 个 · 今天到期')
  })
})

describe('关联进度', () => {
  const today = '2026-11-24'
  const g = goal({ id: 'g', period: '2026', createdAt: new Date(2026, 10, 20).getTime(), progress: { type: 'linked', by: 'tasks' } })
  const task = (id: string, status: Task['status'], goalId: string | null = 'g'): Task => ({
    id, title: id, notes: '', date: null, someday: false, repeat: 'none', category: null, important: false, status, closedAt: null, goalId, createdAt: 1,
  })
  const habit = (id: string): Habit => ({ id, name: id, emoji: '', category: null, kind: 'check', target: 1, unit: '', schedule: { type: 'daily' }, start: '2026-11-01', pauses: [], goalId: 'g', createdAt: 1 })
  const saving = (id: string, target: number, saved: number): SavingGoal => ({ id, name: id, emoji: '', target, deadline: null, moves: [{ date: today, amount: saved, note: '' }], goalId: 'g', createdAt: 1 })
  const links = (p: Partial<Links>): Links => ({ tasks: [], habits: [], logs: {}, savings: [], today, ...p })

  it('按任务：完成的 ÷ 全部，取消的和别的目标的不算', () => {
    const l = links({ tasks: [task('a', 'done'), task('b', 'open'), task('c', 'cancelled'), task('d', 'done', 'other'), task('e', 'done', null)] })
    expect(linkedProgress(g, 'tasks', l)).toBe(0.5)
    expect(linkedTo(g, l).tasks.map((t) => t.id)).toEqual(['a', 'b'])
    expect(progressOf(g, l)).toBe(0.5)
    expect(progressOf(g)).toBe(0) // 没给来源
  })

  it('按习惯：从目标开始那天到今天的完成率，几个取平均', () => {
    const done = { v: 1 }
    const l = links({
      habits: [habit('h1'), habit('h2')],
      // h1：20、21、22 做了，23 没做，今天还没做不算 → 3/4；h2：都做了 → 1
      logs: { h1: { '2026-11-20': done, '2026-11-21': done, '2026-11-22': done }, h2: { '2026-11-20': done, '2026-11-21': done, '2026-11-22': done, '2026-11-23': done } },
    })
    expect(linkedProgress(g, 'habits', l)).toBeCloseTo((0.75 + 1) / 2)
  })

  it('按存钱：加总已存 ÷ 加总目标，最多 1', () => {
    expect(linkedProgress(g, 'savings', links({ savings: [saving('s1', 1000, 300), saving('s2', 1000, 500)] }))).toBe(0.4)
    expect(linkedProgress(g, 'savings', links({ savings: [saving('s1', 100, 300)] }))).toBe(1)
  })

  it('习惯的完成率：从建立那天和期间开始比较晚的算起，算到今天、截止日、结束那天比较早的', () => {
    const done = { v: 1 }
    const logs = { h1: { '2026-11-20': done, '2026-11-21': done, '2026-11-22': done } }
    // 建立在 11 月 20 日、已经在 11 月 22 日完成：只算 20–22，3/3
    const closed = { ...g, status: 'done' as const, log: [goalLog('status', '2026-11-22', 'l', { status: 'done', note: '完成' })] }
    expect(habitRateFor(closed, habit('h1'), links({ logs }))).toBe(1)
    // 2027 年度的目标在 2026 年 11 月建立：期间还没开始，没有可算的天
    expect(habitRateFor({ ...g, period: '2027' }, habit('h1'), links({ logs }))).toBeNull()
    // 习惯比目标晚开始：开始以前的天不算（22 做了，23 没做 → 1/2）
    expect(habitRateFor(g, { ...habit('h1'), start: '2026-11-22' }, links({ logs }))).toBe(0.5)
    // 暂停的日子不算（21–22 暂停：20 做了、23 没做 → 1/2）
    expect(habitRateFor(g, { ...habit('h1'), pauses: [{ from: '2026-11-21', to: '2026-11-23' }] }, links({ logs }))).toBe(0.5)
  })

  it('完成率都算不出来是 0', () => {
    expect(linkedProgress({ ...g, period: '2027' }, 'habits', links({ habits: [habit('h1')] }))).toBe(0)
  })

  it('进度满了才问要不要标为完成；按习惯算的不问', () => {
    const tasks = [task('a', 'done')]
    expect(suggestsFinish(g, links({ tasks }))).toBe(true)
    expect(suggestsFinish({ ...g, status: 'done' }, links({ tasks }))).toBe(false)
    const byHabit = { ...g, progress: { type: 'linked' as const, by: 'habits' as const } }
    expect(suggestsFinish(byHabit, links({ habits: [habit('h1')], logs: { h1: { '2026-11-20': { v: 1 }, '2026-11-21': { v: 1 }, '2026-11-22': { v: 1 }, '2026-11-23': { v: 1 } } } }))).toBe(false)
    expect(suggestsFinish(g, links({}))).toBe(false) // 没关联是 0%
  })

  it('卡片上的关联说明', () => {
    expect(progressText(g, links({ tasks: [task('a', 'done'), task('b', 'open')] }))).toBe('任务 1 / 2 件')
    expect(progressText(g, links({}))).toBe('还没有关联任务')
    expect(progressText({ ...g, progress: { type: 'linked', by: 'habits' } }, links({ habits: [habit('h1')] }))).toBe('1 个习惯的完成率')
    expect(progressText({ ...g, progress: { type: 'linked', by: 'savings' } }, links({ savings: [saving('s1', 600000, 300000)] }))).toBe('已存 RM 3,000.00 / RM 6,000.00')
  })

  it('可以关联的任务：没完成的和已经关联的，取消的不列，按日期排', () => {
    const t = (id: string, status: Task['status'], goalId: string | null, date: string | null) => ({ ...task(id, status, goalId), date })
    const l = links({ tasks: [t('late', 'open', null, '2026-12-01'), t('x', 'cancelled', 'g', null), t('done-mine', 'done', 'g', '2026-11-01'), t('done-other', 'done', null, null), t('other-goal', 'open', 'other', '2026-11-25'), t('nodate', 'open', null, null)] })
    expect(linkCandidates(g, l).tasks.map((x) => x.id)).toEqual(['done-mine', 'other-goal', 'late', 'nodate'])
  })

  it('选目标的清单：进行中的，加上现在选着的', () => {
    const list = [goal({ id: 'a' }), goal({ id: 'b', status: 'done' }), goal({ id: 'c', status: 'paused' })]
    expect(pickableGoals(list, null).map((x) => x.id)).toEqual(['a', 'c'])
    expect(pickableGoals(list, 'b').map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })

  it('编辑进度：换方式整份换，手动的从现在的进度开始；关联只改 by；数字只写改过的', () => {
    const form = { kind: 'linked' as const, by: 'habits' as const, start: null, target: null, unit: '' }
    expect(progressEdit(g, form)).toEqual([{ path: ['progress', 'by'], value: 'habits' }])
    expect(progressEdit(g, { ...form, by: 'tasks' })).toEqual([])
    expect(progressEdit(g, { ...form, kind: 'manual' }, links({ tasks: [task('a', 'done'), task('b', 'open')] }))).toEqual([{ path: ['progress'], value: { type: 'manual', pct: 50 } }])
    const num = goal({ id: 'n', progress: { type: 'number', start: 72, current: 69, target: 65, unit: 'kg' } })
    expect(progressEdit(num, { kind: 'number', by: 'tasks', start: 72, target: 63, unit: 'kg' })).toEqual([{ path: ['progress', 'target'], value: 63 }])
    expect(progressEdit(goal({ id: '' }), { kind: 'number', by: 'tasks', start: 0, target: 10, unit: '本' })).toEqual([{ path: ['progress'], value: { type: 'number', start: 0, current: 0, target: 10, unit: '本' } }])
  })

  it('还没关联或来源删光了是 0', () => {
    expect(linkedProgress(g, 'tasks', links({}))).toBe(0)
    expect(linkedProgress(g, 'habits', links({}))).toBe(0)
    expect(linkedProgress(g, 'savings', links({}))).toBe(0)
  })
})
