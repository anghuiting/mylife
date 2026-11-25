import { describe as group, expect, it, vi } from 'vitest'
import type { Habit, Logs } from '../types'
import { addDays, dow, monthStart, mondayOf, watchToday } from './dates'
import { buildLog, currentStreak, dayState, describe, firstEmoji, groupLogs, heatmap, isDue, monthlyTrend, newStart, pauseFrom, rate, ruleChange, ruleOn, streaks, summary, switchKind, tally, todayList, weeklyTrend, weekState } from './habits'

const T = '2026-11-23' // 周一
const H = (p: Partial<Habit> = {}): Habit => ({
  id: 'h', name: '喝水', emoji: '💧', category: null, kind: 'count', target: 8, unit: '杯',
  schedule: { type: 'daily' }, start: '2026-11-01', pauses: [], createdAt: 0, ...p,
})
const check = (p: Partial<Habit> = {}) => H({ kind: 'check', target: 1, unit: '', ...p })
const done = (...dates: string[]): Logs => Object.fromEntries(dates.map((d) => [d, { v: 1 }]))

group('dates', () => {
  it('星期和周一', () => {
    expect(dow('2026-11-22')).toBe(0)
    expect(mondayOf('2026-11-22')).toBe('2026-11-16')
    expect(mondayOf(T)).toBe(T)
    expect(mondayOf('2027-01-01')).toBe('2026-12-28')
  })
  it('往前数几个月的 1 号，月底也不会算错', () => {
    expect(monthStart('2027-03-31', 11)).toBe('2026-04-01')
    expect(monthStart('2027-01-30', 11)).toBe('2026-02-01')
    expect(monthStart(T, 0)).toBe('2026-11-01')
  })
})

group('isDue', () => {
  it('按安排、开始日期、暂停判断', () => {
    expect(isDue(H(), '2026-11-10')).toBe(true)
    expect(isDue(H(), '2026-10-31')).toBe(false)
    const mwf = H({ schedule: { type: 'days', days: [1, 3, 5] } })
    expect(isDue(mwf, T)).toBe(true)
    expect(isDue(mwf, '2026-11-22')).toBe(false)
    expect(isDue(H({ schedule: { type: 'weekly', times: 3 } }), T)).toBe(false)
    const p = H({ pauses: [{ from: '2026-11-10', to: '2026-11-15' }, { from: '2026-11-20', to: null }] })
    expect(isDue(p, '2026-11-10')).toBe(false)
    expect(isDue(p, '2026-11-14')).toBe(false)
    expect(isDue(p, '2026-11-15')).toBe(true)
    expect(isDue(p, T)).toBe(false)
  })
})

group('dayState', () => {
  const s = (logs: Logs, d: string, h = H()) => dayState(h, logs, d, T)
  it('完成、部分、跳过、漏掉、待做', () => {
    expect(s({ '2026-11-20': { v: 8 } }, '2026-11-20')).toBe('done')
    expect(s({ '2026-11-20': { v: 9 } }, '2026-11-20')).toBe('done')
    expect(s({ '2026-11-20': { v: 5 } }, '2026-11-20')).toBe('partial')
    expect(s({ '2026-11-20': { v: 0, skip: true } }, '2026-11-20')).toBe('skipped')
    expect(s({}, '2026-11-19')).toBe('missed')
    expect(s({}, T)).toBe('pending')
    expect(s({ [T]: { v: 5 } }, T)).toBe('partial')
  })
  it('开始以前、未来、暂停期间是 none', () => {
    expect(s({}, '2026-10-31')).toBe('none')
    expect(s({}, '2026-11-24')).toBe('none')
    expect(s({}, '2026-11-12', H({ pauses: [{ from: '2026-11-10', to: '2026-11-15' }] }))).toBe('none')
  })
  it('休息日没记是 rest，记了照样显示', () => {
    const mwf = H({ schedule: { type: 'days', days: [1, 3, 5] } })
    expect(s({}, '2026-11-22', mwf)).toBe('rest')
    expect(s({ '2026-11-22': { v: 8 } }, '2026-11-22', mwf)).toBe('done')
  })
  it('每周 N 次的习惯没记的天都是 rest', () => {
    const w = H({ schedule: { type: 'weekly', times: 3 } })
    expect(s({}, '2026-11-19', w)).toBe('rest')
    expect(s({}, T, w)).toBe('rest')
  })
})

group('weekState', () => {
  const W = check({ schedule: { type: 'weekly', times: 2 }, start: '2026-11-02' })
  it('达标、漏掉、跳过、进行中', () => {
    expect(weekState(W, done('2026-11-03', '2026-11-05'), '2026-11-02', T)).toEqual({ count: 2, state: 'achieved' })
    expect(weekState(W, done('2026-11-17'), '2026-11-16', T)).toEqual({ count: 1, state: 'missed' })
    const sk = { ...done('2026-11-17'), '2026-11-18': { v: 0, skip: true } }
    expect(weekState(W, sk, '2026-11-16', T)).toEqual({ count: 1, state: 'skipped' })
    expect(weekState(W, {}, T, T)).toEqual({ count: 0, state: 'pending' })
  })
  it('开始那周、暂停过的周没达标不算', () => {
    const late = { ...W, start: '2026-11-04' }
    expect(weekState(late, done('2026-11-05'), '2026-11-02', T)).toEqual({ count: 1, state: 'none' })
    expect(weekState(late, {}, '2026-10-26', T)).toEqual({ count: 0, state: 'none' })
    const paused = { ...W, pauses: [{ from: '2026-11-18', to: '2026-11-20' }] }
    expect(weekState(paused, {}, '2026-11-16', T)).toEqual({ count: 0, state: 'none' })
  })
})

group('describe', () => {
  it('安排和目标的文字', () => {
    expect(describe(H())).toBe('每天 8 杯')
    expect(describe(check())).toBe('每天')
    expect(describe(check({ schedule: { type: 'days', days: [1, 3, 5] } }))).toBe('每周一、三、五')
    expect(describe(check({ schedule: { type: 'days', days: [0, 6, 1] } }))).toBe('每周一、六、日')
    expect(describe(check({ schedule: { type: 'weekly', times: 3 } }))).toBe('每周 3 次')
    expect(describe(H({ kind: 'duration', target: 30, unit: '分钟', schedule: { type: 'days', days: [1, 3, 5] } }))).toBe('每周一、三、五 · 每次 30 分钟')
    expect(describe(H({ target: 5, unit: '公里', schedule: { type: 'weekly', times: 3 } }))).toBe('每周 3 次 · 每次 5 公里')
  })
})

group('firstEmoji', () => {
  it('只取第一个 emoji，组合 emoji 保持完整', () => {
    expect(firstEmoji('💧')).toBe('💧')
    expect(firstEmoji('🏋️‍♀️abc')).toBe('🏋️‍♀️')
    expect(firstEmoji('  🌱')).toBe('🌱')
    expect(firstEmoji('🇲🇾')).toBe('🇲🇾')
    expect(firstEmoji('1️⃣')).toBe('1️⃣')
    expect(firstEmoji('喝😀')).toBe('😀')
    expect(firstEmoji('abc')).toBe(null)
    expect(firstEmoji('')).toBe(null)
  })
})

group('buildLog', () => {
  it('不写空字段，什么都没有就返回 null', () => {
    expect(buildLog(5, false, '')).toStrictEqual({ v: 5 })
    expect(buildLog(0, true, ' 生病 ')).toStrictEqual({ v: 0, skip: true, note: '生病' })
    expect(buildLog(3, false, '累')).toStrictEqual({ v: 3, note: '累' })
    expect(buildLog(0, false, '  ')).toBe(null)
  })
})

group('groupLogs', () => {
  it('跨年的记录合并到同一个习惯', () => {
    expect(groupLogs([
      { habitId: 'a', days: { '2026-12-31': { v: 1 } } },
      { habitId: 'a', days: { '2027-01-01': { v: 1 } } },
      { habitId: 'b', days: { '2027-01-01': { v: 2 } } },
      { habitId: 'c' },
    ])).toEqual({
      a: { '2026-12-31': { v: 1 }, '2027-01-01': { v: 1 } },
      b: { '2027-01-01': { v: 2 } },
      c: {},
    })
  })
})

group('streaks', () => {
  const C = check({ start: '2026-11-17' })
  const skip19: Logs = { ...done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21', '2026-11-22'), '2026-11-19': { v: 0, skip: true } }
  it('跳过不打断，今天没做不打断', () => {
    expect(streaks(C, skip19, T)).toEqual({ current: 5, longest: 5 })
    expect(streaks(C, { ...skip19, ...done(T) }, T)).toEqual({ current: 6, longest: 6 })
  })
  it('漏掉一天重新数', () => {
    expect(streaks(C, done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21', '2026-11-22'), T)).toEqual({ current: 3, longest: 3 })
  })
  it('今天没做满不打断，昨天没做满打断', () => {
    const h = H({ start: '2026-11-21' })
    expect(streaks(h, { '2026-11-21': { v: 8 }, '2026-11-22': { v: 8 }, [T]: { v: 5 } }, T)).toEqual({ current: 2, longest: 2 })
    expect(streaks(h, { '2026-11-21': { v: 8 }, '2026-11-22': { v: 5 }, [T]: { v: 8 } }, T)).toEqual({ current: 1, longest: 1 })
  })
  it('休息日不打断', () => {
    const mwf = check({ schedule: { type: 'days', days: [1, 3, 5] }, start: '2026-11-16' })
    expect(streaks(mwf, done('2026-11-16', '2026-11-18', '2026-11-20'), T)).toEqual({ current: 3, longest: 3 })
  })
  it('每周 N 次按周数', () => {
    const W = check({ schedule: { type: 'weekly', times: 2 }, start: '2026-11-02' })
    const two = done('2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12', '2026-11-17')
    expect(streaks(W, two, T)).toEqual({ current: 0, longest: 2 })
    expect(streaks(W, { ...two, '2026-11-18': { v: 0, skip: true } }, T)).toEqual({ current: 2, longest: 2 })
  })
})

group('rate', () => {
  const C = check({ start: '2026-11-17' })
  const logs: Logs = { ...done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21'), '2026-11-19': { v: 0, skip: true } }
  it('跳过不算，今天没做不算，做了就算', () => {
    expect(rate(C, logs, '2026-11-17', T, T)).toBe(0.8)
    expect(rate(C, { ...logs, ...done(T) }, '2026-11-17', T, T)).toBeCloseTo(5 / 6, 5)
  })
  it('休息日的记录不算，没做满不算', () => {
    const mwf = check({ schedule: { type: 'days', days: [1, 3, 5] }, start: '2026-11-16' })
    expect(rate(mwf, done('2026-11-16', '2026-11-20', '2026-11-22'), '2026-11-16', T, T)).toBeCloseTo(2 / 3, 5)
    expect(rate(H({ start: '2026-11-21' }), { '2026-11-21': { v: 8 }, '2026-11-22': { v: 5 } }, '2026-11-21', T, T)).toBe(0.5)
  })
  it('没有可算的天返回 null', () => {
    expect(rate(H({ start: T }), {}, T, T, T)).toBe(null)
  })
  it('每周 N 次：每周 min(次数/N, 1) 取平均，本周没达标不算', () => {
    const W = check({ schedule: { type: 'weekly', times: 2 }, start: '2026-11-02' })
    expect(rate(W, done('2026-11-03', '2026-11-05', '2026-11-10'), '2026-11-02', T, T)).toBe(0.5)
  })
})

group('summary', () => {
  it('按天的习惯', () => {
    const logs: Logs = { ...done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21', '2026-11-22'), '2026-11-19': { v: 0, skip: true } }
    expect(summary(check({ start: '2026-11-17' }), logs, T)).toEqual({ unit: '天', current: 5, longest: 5, recentLabel: '近 30 天', recent: 1, all: 1 })
  })
  it('每周 N 次的习惯', () => {
    const W = check({ schedule: { type: 'weekly', times: 2 }, start: '2026-11-02' })
    expect(summary(W, done('2026-11-03', '2026-11-05', '2026-11-10'), T)).toEqual({ unit: '周', current: 0, longest: 1, recentLabel: '近 4 周', recent: 0.5, all: 0.5 })
  })
})

group('trends', () => {
  const C = check({ start: '2026-11-17' })
  const logs: Logs = { ...done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21'), '2026-11-19': { v: 0, skip: true } }
  it('近 12 周和近 12 个月，最后一个是现在', () => {
    expect(weeklyTrend(C, logs, T)).toEqual([...Array(10).fill(null), 0.8, null])
    expect(monthlyTrend(C, logs, T)).toEqual([...Array(11).fill(null), 0.8])
  })
})

group('heatmap', () => {
  const logs: Logs = {
    '2026-11-16': { v: 8 }, '2026-11-17': { v: 5 }, '2026-11-18': { v: 2 }, '2026-11-19': { v: 7 },
    '2026-11-20': { v: 0, skip: true }, '2026-11-22': { v: 9 },
  }
  it('53 周，按周一对齐，深浅按完成程度', () => {
    const cols = heatmap(H(), logs, T)
    expect(cols).toHaveLength(53)
    expect(cols.every((c) => c.length === 7)).toBe(true)
    expect(cols[0][0]).toEqual({ date: '2025-11-24', level: null, skipped: false })
    expect(cols[52][0]).toEqual({ date: T, level: null, skipped: false })
    expect(cols[52][1].level).toBe(null)
    expect(cols[51].map((c) => c.level)).toEqual([4, 2, 1, 3, null, 0, 4])
    expect(cols[51].map((c) => c.skipped)).toEqual([false, false, false, false, true, false, false])
  })
  it('今天是周日时最后一列刚好到今天', () => {
    const cols = heatmap(H(), logs, '2026-11-22')
    expect(cols[52][0].date).toBe('2026-11-16')
    expect(cols[52][6]).toEqual({ date: '2026-11-22', level: 4, skipped: false })
  })
})

group('todayList', () => {
  it('今天该做的、休息的、完成数', () => {
    const A = check({ id: 'a', createdAt: 1 })
    const B = check({ id: 'b', createdAt: 2, schedule: { type: 'days', days: [2, 4, 6] } })
    const C = check({ id: 'c', createdAt: 3, schedule: { type: 'weekly', times: 3 } })
    const D = H({ id: 'd', createdAt: 4 })
    const E = H({ id: 'e', createdAt: 5, pauses: [{ from: '2026-11-20', to: null }] })
    const r = todayList([E, D, C, B, A], { a: done(T), d: { [T]: { v: 0, skip: true } } }, T)
    expect(r.due.map((i) => i.habit.id)).toEqual(['a', 'c', 'd'])
    expect(r.resting.map((h) => h.id)).toEqual(['b'])
    expect(r.due[1].week).toEqual({ count: 0, times: 3, achieved: false })
    expect([r.done, r.total]).toEqual([1, 2])
  })
  it('每周 N 次这周已达标，今天也算完成', () => {
    const C = check({ id: 'c', schedule: { type: 'weekly', times: 2 } })
    const r = todayList([C], { c: done('2026-11-23', '2026-11-24') }, '2026-11-26')
    expect(r.due[0].week).toEqual({ count: 2, times: 2, achieved: true })
    expect([r.done, r.total]).toEqual([1, 1])
  })
})

group('newStart', () => {
  it('只有真的补记了才把开始日期提前', () => {
    const h = H({ start: '2026-11-10' })
    expect(newStart(h, '2026-11-01', { v: 3 })).toBe('2026-11-01')
    expect(newStart(h, '2026-11-01', null)).toBe(null)
    expect(newStart(h, '2026-11-01', { v: 0, skip: true })).toBe(null)
    expect(newStart(h, '2026-11-01', { v: 0, note: '忘了' })).toBe(null)
    expect(newStart(h, '2026-11-12', { v: 3 })).toBe(null)
  })
})

group('switchKind', () => {
  it('换记录方式时用默认目标，点同一个不变', () => {
    const f = { kind: 'count' as const, target: 8, unit: '杯' }
    expect(switchKind(f, 'count')).toBe(f)
    expect(switchKind(f, 'check')).toEqual({ kind: 'check', target: 1, unit: '' })
    expect(switchKind(f, 'duration')).toEqual({ kind: 'duration', target: 30, unit: '分钟' })
    expect(switchKind({ kind: 'check', target: 1, unit: '' }, 'count')).toEqual({ kind: 'count', target: 1, unit: '次' })
  })
})

group('watchToday', () => {
  it('一直开着过了午夜，日期会自己更新', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 23, 23, 59, 30) })
    const seen: string[] = []
    const stop = watchToday((d) => seen.push(d))
    vi.advanceTimersByTime(60_000)
    expect(seen).toEqual(['2026-11-24'])
    vi.advanceTimersByTime(60_000)
    expect(seen).toEqual(['2026-11-24'])
    stop()
    vi.useRealTimers()
  })
})

group('currentStreak', () => {
  it('从今天往回数，和 streaks 的当前连续一致', () => {
    const C = check({ start: '2026-11-17' })
    const skip19: Logs = { ...done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21', '2026-11-22'), '2026-11-19': { v: 0, skip: true } }
    expect(currentStreak(C, skip19, T)).toBe(5)
    expect(currentStreak(C, { ...skip19, ...done(T) }, T)).toBe(6)
    expect(currentStreak(C, done('2026-11-17', '2026-11-18', '2026-11-20', '2026-11-21', '2026-11-22'), T)).toBe(3)
    const h = H({ start: '2026-11-21' })
    expect(currentStreak(h, { '2026-11-21': { v: 8 }, '2026-11-22': { v: 8 }, [T]: { v: 5 } }, T)).toBe(2)
    expect(currentStreak(h, { '2026-11-21': { v: 8 }, '2026-11-22': { v: 5 }, [T]: { v: 8 } }, T)).toBe(1)
    const mwf = check({ schedule: { type: 'days', days: [1, 3, 5] }, start: '2026-11-16' })
    expect(currentStreak(mwf, done('2026-11-16', '2026-11-18', '2026-11-20'), T)).toBe(3)
    const W = check({ schedule: { type: 'weekly', times: 2 }, start: '2026-11-02' })
    const two = done('2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12', '2026-11-17')
    expect(currentStreak(W, two, T)).toBe(0)
    expect(currentStreak(W, { ...two, '2026-11-18': { v: 0, skip: true } }, T)).toBe(2)
  })
  it('不会从开始那天一路数过来', () => {
    const old = check({ start: '2016-11-23' })
    const logs: Logs = {}
    for (let d = '2016-11-23'; d <= T; d = addDays(d, 1)) logs[d] = { v: 1 }
    delete logs['2026-11-20']
    const t0 = performance.now()
    for (let i = 0; i < 20; i++) expect(currentStreak(old, logs, T)).toBe(3)
    expect(performance.now() - t0).toBeLessThan(20)
  })
})

group('pauseFrom', () => {
  it('今天已经做完就从明天开始暂停，没做完从今天', () => {
    expect(pauseFrom(check(), done(T), T)).toBe('2026-11-24')
    expect(pauseFrom(check(), {}, T)).toBe(T)
    expect(pauseFrom(H(), { [T]: { v: 5 } }, T)).toBe(T)
    expect(pauseFrom(H(), { [T]: { v: 8 } }, T)).toBe('2026-11-24')
    expect(pauseFrom(check({ schedule: { type: 'weekly', times: 3 } }), done(T), T)).toBe('2026-11-24')
  })
})

group('改安排不改写过去', () => {
  const daily = { type: 'daily' } as const
  const A = { schedule: daily, target: 4 }
  const B = { schedule: daily, target: 6 }

  it('ruleOn：用第一个不早于那天的旧规则，没有就用现在的；key 的顺序不影响', () => {
    const h = H({ past: { '2026-11-20': B, '2026-11-10': A } })
    expect(ruleOn(h, '2026-11-05').target).toBe(4)
    expect(ruleOn(h, '2026-11-10').target).toBe(4)
    expect(ruleOn(h, '2026-11-15').target).toBe(6)
    expect(ruleOn(h, '2026-11-21').target).toBe(8)
    expect(ruleOn(H(), '2026-11-21')).toEqual(H())
  })

  it('另一台设备时钟快，留下今天或以后的 key：今天照样用现在的规则，以前的天用那条', () => {
    const h = H({ target: 6, past: { [T]: { schedule: daily, target: 8 } } })
    expect(ruleOn(h, T, T).target).toBe(6)
    expect(ruleOn(h, '2026-11-20', T).target).toBe(8)
    expect(dayState(h, { [T]: { v: 6 } }, T, T)).toBe('done')
    expect(todayList([h], { h: { [T]: { v: 6 } } }, T).done).toBe(1)
    expect(dayState(h, { '2026-11-20': { v: 7 } }, '2026-11-20', T)).toBe('partial')
  })

  it('已经有昨天或以后的 key 时再改不写：不然更早的天会改用这次的规则', () => {
    const h = H({ target: 6, past: { [T]: { schedule: daily, target: 8 } } })
    expect(ruleChange(h, { schedule: daily, target: 5 }, T)).toBeNull()
    expect(ruleChange(H({ past: { '2026-11-22': A } }), { schedule: daily, target: 5 }, T)).toBeNull()
  })

  it('改了每天目标：以前的天照旧按原来的目标', () => {
    const h = H({ target: 6, past: { '2026-11-19': { schedule: daily, target: 8 } } })
    const logs: Logs = { '2026-11-18': { v: 7 }, '2026-11-20': { v: 7 } }
    expect(dayState(h, logs, '2026-11-18', T)).toBe('partial')
    expect(dayState(h, logs, '2026-11-20', T)).toBe('done')
    const cell = heatmap(h, logs, T).flat().find((c) => c.date === '2026-11-18')!
    expect(cell.level).toBe(3)
  })

  // 11-02 开始每天打勾，11-16 起改成每周 3 次
  const switched = check({ schedule: { type: 'weekly', times: 3 }, start: '2026-11-02', past: { '2026-11-15': { schedule: daily, target: 1 } } })
  const logs = done('2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-16', '2026-11-17')

  it('每天改成每周 3 次：以前那几周照旧按天算，这一周按周算', () => {
    expect(rate(switched, logs, '2026-11-02', '2026-11-08', T)).toBe(1)
    expect(rate(switched, logs, '2026-11-09', '2026-11-15', T)).toBe(0)
    expect(isDue(switched, '2026-11-10')).toBe(true)
    expect(isDue(switched, '2026-11-17')).toBe(false)
    expect(weekState(switched, logs, '2026-11-16', '2026-11-18')).toEqual({ count: 2, state: 'pending' })
  })

  it('tally：这一周按周算，记下这一周做了几次', () => {
    const t = tally(switched, logs, '2026-11-16', '2026-11-22', '2026-11-18')
    expect(t.days.due).toBe(0)
    expect(t.last).toEqual({ count: 2, times: 3 })
    expect(t.weeks.counted).toBe(0)
    const before = tally(switched, logs, '2026-11-02', '2026-11-15', '2026-11-18')
    expect(before.days).toEqual({ done: 7, due: 14 })
    expect(before.last).toBeNull()
  })

  it('连续：换了「按天 ↔ 每周」从换的那天算起；只改目标照算', () => {
    const now = '2026-11-30'
    const l = { ...logs, '2026-11-10': { v: 1 }, '2026-11-11': { v: 1 }, '2026-11-12': { v: 1 }, '2026-11-18': { v: 1 }, '2026-11-23': { v: 1 }, '2026-11-24': { v: 1 }, '2026-11-25': { v: 1 } }
    expect(streaks(switched, l, now)).toEqual({ current: 2, longest: 2 })
    expect(currentStreak(switched, l, now)).toBe(2)
    const target = H({ target: 6, start: '2026-11-20', past: { '2026-11-21': { schedule: daily, target: 8 } } })
    const t: Logs = { '2026-11-20': { v: 8 }, '2026-11-21': { v: 8 }, '2026-11-22': { v: 6 } }
    expect(currentStreak(target, t, '2026-11-22')).toBe(3)
  })

  it('ruleChange：安排或目标有变才写，今天已经写过、今天才开始的不写', () => {
    const h = H({ start: '2026-11-01' })
    expect(ruleChange(h, { schedule: daily, target: 8 }, T)).toBeNull()
    expect(ruleChange(h, { schedule: { type: 'weekly', times: 3 }, target: 8 }, T)).toEqual({ path: ['past', '2026-11-22'], value: { schedule: daily, target: 8 } })
    expect(ruleChange(h, { schedule: daily, target: 6 }, T)).toEqual({ path: ['past', '2026-11-22'], value: { schedule: daily, target: 8 } })
    expect(ruleChange(H({ past: { '2026-11-22': A } }), { schedule: daily, target: 6 }, T)).toBeNull()
    expect(ruleChange(H({ start: T }), { schedule: daily, target: 6 }, T)).toBeNull()
  })
})
