import { describe, expect, it } from 'vitest'
import type { Entry, Habit, Sop, SopRun, WellDay } from '../types'
import {
  blankDay, dayMood, latestRun, periodKey, sleepMinutes, sopStats, symptomDays, todaySops, toggleStep, waterHabit, weightChange, wellnessLoaded, lastDays, average,
} from './wellness'

const T = '2026-11-23' // 周一
const sop = (id: string, p: Partial<Sop> = {}): Sop => ({
  id, name: id, emoji: '🌅', freq: { type: 'daily' }, time: null, createdAt: 0,
  steps: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], ...p,
})
const run = (done: string[], complete = false): SopRun => ({ done, complete, at: 0 })
const day = (p: Partial<WellDay>): WellDay => ({ ...blankDay(), ...p })

describe('睡眠', () => {
  it('跨午夜加 24 小时，缺一个就不算', () => {
    expect(sleepMinutes({ bed: '23:40', wake: '07:10', quality: null })).toBe(450)
    expect(sleepMinutes({ bed: '01:00', wake: '08:30', quality: null })).toBe(450)
    expect(sleepMinutes({ bed: null, wake: '07:00', quality: null })).toBe(null)
  })
})

describe('SOP 周期', () => {
  it('每天、固定几天是那天；每周是那周周一；每月是那个月；需要时没有固定周期', () => {
    expect(periodKey(sop('d'), T)).toBe(T)
    expect(periodKey(sop('d', { freq: { type: 'days', days: [1, 3] } }), T)).toBe(T)
    expect(periodKey(sop('w', { freq: { type: 'weekly' } }), '2026-11-29')).toBe('W2026-11-23')
    expect(periodKey(sop('m', { freq: { type: 'monthly' } }), T)).toBe('M2026-11')
    expect(periodKey(sop('o', { freq: { type: 'ondemand' } }), T)).toBe(null)
  })
  it('今天的清单：按时间排、没时间的在后面；完成的放一边；需要时的单独放；固定几天只在那几天', () => {
    const sops = [
      sop('night', { time: '22:30', createdAt: 1 }),
      sop('morning', { time: '07:00', createdAt: 2 }),
      sop('notime', { createdAt: 3 }),
      sop('wed', { freq: { type: 'days', days: [3] }, createdAt: 4 }),
      sop('weekly', { freq: { type: 'weekly' }, createdAt: 5 }),
      sop('pack', { freq: { type: 'ondemand' }, createdAt: 6 }),
    ]
    const r = todaySops(sops, { weekly: { 'W2026-11-23': run(['a', 'b'], true) } }, T)
    expect(r.due.map((s) => s.id)).toEqual(['morning', 'night', 'notime'])
    expect(r.done.map((s) => s.id)).toEqual(['weekly'])
    expect(r.ondemand.map((s) => s.id)).toEqual(['pack'])
  })
  it('打勾时按当时的步骤算完成', () => {
    const s = sop('d')
    expect(toggleStep(s, run(['a']), 'b')).toEqual({ done: ['a', 'b'], complete: true, at: 0 })
    expect(toggleStep(s, run(['a', 'b'], true), 'a')).toEqual({ done: ['b'], complete: false, at: 0 })
  })
  it('最近一次「需要时」的运行', () => {
    expect(latestRun({ '2026-11-01#x': run(['a']), '2026-11-20#y': run([]) })?.[0]).toBe('2026-11-20#y')
    expect(latestRun({})).toBe(null)
  })
  it('完成统计：每天的只算该出现的日子；每周算周；需要时算次数；改步骤不改以前的完成', () => {
    const dates = lastDays(T, 7) // 11-17 … 11-23
    const daily = sop('d', { steps: [{ id: 'a', text: 'A' }, { id: 'new', text: '后来加的' }] })
    const runs = { '2026-11-17': run(['a'], true), '2026-11-18': run(['a'], true), '2026-11-20': run(['a']) }
    expect(sopStats(daily, runs, dates, T)).toEqual({ done: 2, total: 7, unit: '天' })
    const mwf = sop('m', { freq: { type: 'days', days: [1, 3, 5] } })
    expect(sopStats(mwf, { '2026-11-18': run([], true) }, dates, T)).toEqual({ done: 1, total: 3, unit: '天' })
    const weekly = sop('w', { freq: { type: 'weekly' } })
    expect(sopStats(weekly, { 'W2026-11-16': run([], true) }, lastDays(T, 14), T)).toEqual({ done: 1, total: 2, unit: '周' })
    expect(sopStats(weekly, { 'W2026-11-16': run([], true), 'W2026-11-23': run([], true) }, lastDays(T, 14), T)).toEqual({ done: 2, total: 3, unit: '周' })
    const pack = sop('p', { freq: { type: 'ondemand' } })
    expect(sopStats(pack, { '2026-11-20#x': run([]), '2026-10-01#y': run([]) }, dates, T)).toEqual({ done: 1, total: 1, unit: '次' })
  })
})

describe('心情和喝水', () => {
  const en = (p: Partial<Entry>): Entry => ({ id: 'e', type: 'diary', date: T, mood: null, title: '', body: '', items: [], photos: [], tags: [], place: '', createdAt: 0, updatedAt: 0, ...p })
  it('这里记的心情优先，没有就用那天最后写、有心情的日记', () => {
    const days = { [T]: day({ mood: 4 }) }
    const entries = [en({ mood: 1, createdAt: 1 }), en({ date: '2026-11-22', mood: 2, createdAt: 1 }), en({ date: '2026-11-22', mood: 3, createdAt: 2 }), en({ date: '2026-11-22', mood: null, createdAt: 3 })]
    expect(dayMood(T, days, entries)).toBe(4)
    expect(dayMood('2026-11-22', days, entries)).toBe(3)
    expect(dayMood('2026-11-21', days, entries)).toBe(null)
  })
  it('喝水习惯：先用设定的；没设就找名字带「水」的数量类习惯，暂停的不算', () => {
    const h = (id: string, p: Partial<Habit>): Habit => ({ id, name: id, emoji: '', category: null, kind: 'count', target: 8, unit: '杯', schedule: { type: 'daily' }, start: '2026-01-01', pauses: [], createdAt: 0, ...p })
    const hs = [h('read', { name: '读书', kind: 'duration' }), h('old', { name: '喝水', pauses: [{ from: '2026-01-02', to: null }] }), h('w', { name: '多喝水' })]
    expect(waterHabit(hs, null)?.id).toBe('w')
    expect(waterHabit(hs, 'read')?.id).toBe('read')
    expect(waterHabit([h('x', { name: '跑步' })], null)).toBe(null)
  })
})

describe('趋势', () => {
  it('最近几天、平均', () => {
    expect(lastDays(T, 3)).toEqual(['2026-11-21', '2026-11-22', T])
    expect(average([450, null, 390])).toBe(420)
    expect(average([null])).toBe(null)
  })
  it('身体不适各出现在哪几天，次数多的在前', () => {
    const days = { '2026-11-21': day({ symptoms: ['头痛'] }), '2026-11-22': day({ symptoms: ['生理期', '头痛'] }), [T]: day({ symptoms: ['生理期'] }), '2026-11-01': day({ symptoms: ['感冒'] }) }
    expect(symptomDays(days, lastDays(T, 3))).toEqual([{ tag: '头痛', dates: ['2026-11-21', '2026-11-22'] }, { tag: '生理期', dates: ['2026-11-22', T] }])
  })
  it('体重：最新值和比范围开头的变化', () => {
    const days = { '2026-11-21': day({ weight: 52.7 }), [T]: day({ weight: 52.4 }) }
    expect(weightChange(days, lastDays(T, 3))).toEqual({ latest: 52.4, change: -0.3 })
    expect(weightChange({}, lastDays(T, 3))).toEqual({ latest: null, change: null })
  })
  it('设置要等服务器确认才用默认值', () => {
    expect(wellnessLoaded({ exists: false, fromCache: true })).toBe(null)
    expect(wellnessLoaded({ exists: false, fromCache: false })?.sops.map((s) => s.name)).toEqual(['早晨流程', '睡前流程', '周末自我照顾'])
  })
})
