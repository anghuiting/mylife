import { describe as group, expect, it } from 'vitest'
import type { Habit, Logs } from '../types'
import { dow, mondayOf } from './dates'
import { buildLog, dayState, describe, firstEmoji, groupLogs, isDue, weekState } from './habits'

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
