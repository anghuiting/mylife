import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../types'
import { blankEvent, dayText, eventWrites, eventProblem, homeCalendarText, itemsByDay, itemTime, layoutDay, monthGrid, moveStart, moveTime, occurrences, repeatText, type CalItem } from './calendar'

const ev = (p: Partial<CalEvent> = {}): CalEvent => ({
  id: 'e', title: 'x', emoji: '📅', note: '', start: '2026-11-24', end: '2026-11-24', time: null, endTime: null,
  repeat: 'none', until: null, skips: [], createdAt: 1, updatedAt: 1, ...p,
})

describe('occurrences', () => {
  it('one-off', () => {
    expect(occurrences(ev(), '2026-11-01', '2026-11-30')).toEqual(['2026-11-24'])
    expect(occurrences(ev(), '2026-12-01', '2026-12-31')).toEqual([])
  })
  it('spans into range', () => {
    expect(occurrences(ev({ start: '2026-11-27', end: '2026-11-29' }), '2026-11-28', '2026-11-28')).toEqual(['2026-11-27'])
  })
  it('weekly', () => {
    expect(occurrences(ev({ start: '2026-11-26', end: '2026-11-26', repeat: 'weekly' }), '2026-11-24', '2026-12-10')).toEqual(['2026-11-26', '2026-12-03', '2026-12-10'])
  })
  it('weekly multi-day started before the range', () => {
    // 每周五到周日：11/27–29, 12/4–6；看 12/5 那天
    expect(occurrences(ev({ start: '2026-11-27', end: '2026-11-29', repeat: 'weekly' }), '2026-12-05', '2026-12-05')).toEqual(['2026-12-04'])
  })
  it('monthly 31st', () => {
    expect(occurrences(ev({ start: '2026-01-31', end: '2026-01-31', repeat: 'monthly' }), '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30'])
  })
  it('yearly leap day', () => {
    expect(occurrences(ev({ start: '2024-02-29', end: '2024-02-29', repeat: 'yearly' }), '2027-01-01', '2028-12-31')).toEqual(['2027-02-28', '2028-02-29'])
  })
  it('daily from long ago', () => {
    expect(occurrences(ev({ start: '2000-01-01', end: '2000-01-01', repeat: 'daily' }), '2026-11-24', '2026-11-25')).toEqual(['2026-11-24', '2026-11-25'])
  })
  it('until and skips', () => {
    const e = ev({ start: '2026-11-26', end: '2026-11-26', repeat: 'weekly', until: '2026-12-10', skips: ['2026-12-03'] })
    expect(occurrences(e, '2026-11-01', '2026-12-31')).toEqual(['2026-11-26', '2026-12-10'])
  })
  it('nothing before the first one', () => {
    expect(occurrences(ev({ start: '2026-11-26', end: '2026-11-26', repeat: 'daily' }), '2026-11-01', '2026-11-25')).toEqual([])
  })
})

describe('itemsByDay', () => {
  it('pieces', () => {
    const m = itemsByDay([ev({ start: '2026-11-24', end: '2026-11-26', time: '22:00', endTime: '02:00' })], '2026-11-01', '2026-11-30')
    expect(m.get('2026-11-24')![0]).toMatchObject({ from: '22:00', to: null, allDay: false, dayN: 1, days: 3 })
    expect(m.get('2026-11-25')![0]).toMatchObject({ from: null, to: null, allDay: true, dayN: 2 })
    expect(m.get('2026-11-26')![0]).toMatchObject({ from: null, to: '02:00', allDay: false, dayN: 3 })
    expect(m.has('2026-11-27')).toBe(false)
  })
  it('ending at midnight stays on one day', () => {
    const m = itemsByDay([ev({ start: '2026-11-24', end: '2026-11-25', time: '23:00', endTime: '00:00' })], '2026-11-01', '2026-11-30')
    expect(m.get('2026-11-24')![0]).toMatchObject({ from: '23:00', to: null, allDay: false, dayN: 1, days: 1 })
    expect(m.has('2026-11-25')).toBe(false)
    const two = itemsByDay([ev({ start: '2026-11-24', end: '2026-11-26', time: '22:00', endTime: '00:00' })], '2026-11-01', '2026-11-30')
    expect([...two.keys()]).toEqual(['2026-11-24', '2026-11-25'])
    expect(two.get('2026-11-25')![0]).toMatchObject({ from: null, to: null, allDay: true, dayN: 2, days: 2 })
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-11-25', time: '23:00', endTime: '00:00', repeat: 'daily' }))).toBeNull()
  })
  it('one-day timed', () => {
    const m = itemsByDay([ev({ time: '10:00', endTime: '11:00' })], '2026-11-24', '2026-11-24')
    expect(m.get('2026-11-24')![0]).toMatchObject({ from: '10:00', to: '11:00', allDay: false, dayN: 1, days: 1 })
  })
  it('only days in range', () => {
    const m = itemsByDay([ev({ start: '2026-11-27', end: '2026-11-29' })], '2026-11-28', '2026-11-30')
    expect([...m.keys()]).toEqual(['2026-11-28', '2026-11-29'])
  })
  it('sort', () => {
    const m = itemsByDay([
      ev({ id: 'a', title: 'a', time: '10:00', endTime: '11:00' }),
      ev({ id: 'b', title: 'b' }),
      ev({ id: 'c', title: 'c', time: '09:00', endTime: '09:30' }),
    ], '2026-11-24', '2026-11-24')
    expect(m.get('2026-11-24')!.map((i) => i.title)).toEqual(['b', 'c', 'a'])
  })
  it('keys', () => {
    const m = itemsByDay([ev({ start: '2026-11-26', end: '2026-11-26', repeat: 'weekly' })], '2026-11-26', '2026-12-03')
    expect(m.get('2026-11-26')![0]).toMatchObject({ key: 'event:e:2026-11-26', occurrence: '2026-11-26', source: 'event', id: 'e' })
    expect(m.get('2026-12-03')![0].occurrence).toBe('2026-12-03')
  })
})

describe('eventProblem', () => {
  it('valid', () => {
    expect(eventProblem(ev({ time: '10:00', endTime: '11:00' }))).toBeNull()
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-11-25', time: '22:00', endTime: '02:00' }))).toBeNull()
  })
  it('end not after start', () => {
    expect(eventProblem(ev({ time: '10:00', endTime: '10:00' }))).not.toBeNull()
    expect(eventProblem(ev({ time: '10:00', endTime: '09:00' }))).not.toBeNull()
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-11-23' }))).not.toBeNull()
  })
  it('length vs repeat', () => {
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-11-30', repeat: 'weekly' }))).toBeNull()
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-12-01', repeat: 'weekly' }))).not.toBeNull()
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-11-25', repeat: 'daily' }))).not.toBeNull()
    expect(eventProblem(ev({ start: '2026-11-24', end: '2026-11-25', time: '22:00', endTime: '02:00', repeat: 'daily' }))).not.toBeNull()
  })
  it('until before start', () => {
    expect(eventProblem(ev({ repeat: 'weekly', until: '2026-11-23' }))).not.toBeNull()
    expect(eventProblem(ev({ repeat: 'weekly', until: '2026-11-24' }))).toBeNull()
  })
})

describe('editing', () => {
  const e = ev({ start: '2026-11-26', end: '2026-11-26', repeat: 'weekly', skips: ['2026-12-03'] })
  it('eventWrites writes only changed fields', () => {
    expect(eventWrites(e, { ...e, title: 'y' })).toEqual([{ path: ['title'], value: 'y' }])
    expect(eventWrites(e, { ...e })).toEqual([])
  })
  it('eventWrites clears skips when start or repeat changes', () => {
    expect(eventWrites(e, { ...e, start: '2026-11-27', end: '2026-11-27' })).toContainEqual({ path: ['skips'], value: [] })
    expect(eventWrites(e, { ...e, repeat: 'monthly' })).toContainEqual({ path: ['skips'], value: [] })
    // 这台设备看到的已经是空的也要写：另一台可能刚加了「只删这一次」
    const none = { ...e, skips: [] }
    expect(eventWrites(none, { ...none, repeat: 'daily' })).toEqual([{ path: ['repeat'], value: 'daily' }, { path: ['skips'], value: [] }])
  })
  it('moveTime keeps length', () => {
    expect(moveTime(ev({ time: '10:00', endTime: '11:30' }), '14:00')).toMatchObject({ time: '14:00', end: '2026-11-24', endTime: '15:30' })
    expect(moveTime(ev({ time: '10:00', endTime: '11:00' }), '23:30')).toMatchObject({ end: '2026-11-25', endTime: '00:30' })
    expect(moveTime(ev({ end: '2026-11-25', time: '22:00', endTime: '02:00' }), '20:00')).toMatchObject({ end: '2026-11-25', endTime: '00:00' })
  })
  it('dayText', () => {
    expect(dayText('2026-11-26')).toBe('11月26日 周四')
  })
  it('moveStart keeps length', () => {
    expect(moveStart(ev({ start: '2026-11-27', end: '2026-11-29' }), '2026-12-01')).toMatchObject({ start: '2026-12-01', end: '2026-12-03' })
  })
})

describe('blankEvent', () => {
  it('next full hour today', () => {
    expect(blankEvent('2026-11-24', '2026-11-24', '10:15')).toMatchObject({ id: '', start: '2026-11-24', end: '2026-11-24', time: '11:00', endTime: '12:00', emoji: '📅', repeat: 'none', skips: [] })
  })
  it('09:00 on other days', () => {
    expect(blankEvent('2026-11-30', '2026-11-24', '10:15')).toMatchObject({ start: '2026-11-30', time: '09:00', endTime: '10:00' })
  })
  it('late at night', () => {
    expect(blankEvent('2026-11-24', '2026-11-24', '23:30')).toMatchObject({ start: '2026-11-25', end: '2026-11-25', time: '00:00', endTime: '01:00' })
  })
  it('from an hour', () => {
    expect(blankEvent('2026-11-24', '2026-11-24', '10:15', 23)).toMatchObject({ start: '2026-11-24', end: '2026-11-25', time: '23:00', endTime: '00:00' })
  })
})

describe('layoutDay', () => {
  const item = (title: string, from: string | null, to: string | null): CalItem => ({
    key: title, source: 'event', id: title, occurrence: '2026-11-24', date: '2026-11-24', title, emoji: '', from, to, allDay: false, dayN: 1, days: 1, repeat: 'none',
  })
  it('overlaps side by side', () => {
    const p = layoutDay([item('C', '19:30', '21:00'), item('A', '10:00', '11:00'), item('B', '10:30', '11:30')])
    const by = (t: string) => p.find((x) => x.item.title === t)!
    expect(by('A')).toMatchObject({ top: 600, height: 60, col: 0, cols: 2 })
    expect(by('B')).toMatchObject({ top: 630, col: 1, cols: 2 })
    expect(by('C')).toMatchObject({ top: 1170, height: 90, col: 0, cols: 1 })
  })
  it('pieces of a cross-day event', () => {
    expect(layoutDay([item('late', '22:00', null)])[0]).toMatchObject({ top: 1320, height: 120 })
    expect(layoutDay([item('early', null, '02:00')])[0]).toMatchObject({ top: 0, height: 120 })
  })
  it('reuses a free column', () => {
    // A 9–12 占第 0 栏；B 9–10 第 1 栏；C 10–11 接在 B 后面，还是第 1 栏
    const p = layoutDay([item('A', '09:00', '12:00'), item('B', '09:00', '10:00'), item('C', '10:00', '11:00')])
    expect(p.find((x) => x.item.title === 'C')).toMatchObject({ col: 1, cols: 2 })
  })
  it('short ones get room for a line', () => {
    expect(layoutDay([item('s', '10:00', '10:05')])[0]).toMatchObject({ top: 600, height: 30 })
    expect(layoutDay([item('z', '23:50', '23:59')])[0]).toMatchObject({ top: 1410, height: 30 })
  })
  it('skips all-day items', () => {
    expect(layoutDay([{ ...item('all', null, null), allDay: true }])).toEqual([])
  })
})

describe('text', () => {
  it('monthGrid', () => {
    const g = monthGrid('2026-11')
    expect(g).toHaveLength(42)
    expect(g[0]).toBe('2026-10-26')
    expect(g[41]).toBe('2026-12-06')
  })
  it('repeatText', () => {
    expect(repeatText({ start: '2026-11-26', repeat: 'none' })).toBe('')
    expect(repeatText({ start: '2026-11-26', repeat: 'daily' })).toBe('每天')
    expect(repeatText({ start: '2026-11-26', repeat: 'weekly' })).toBe('每周四')
    expect(repeatText({ start: '2026-11-26', repeat: 'monthly' })).toBe('每月 26 号')
    expect(repeatText({ start: '2026-11-26', repeat: 'yearly' })).toBe('每年 11月26日')
  })
  it('itemTime', () => {
    const m = itemsByDay([ev({ start: '2026-11-24', end: '2026-11-26', time: '22:00', endTime: '02:00' })], '2026-11-24', '2026-11-26')
    expect(['2026-11-24', '2026-11-25', '2026-11-26'].map((d) => itemTime(m.get(d)![0]))).toEqual(['22:00', '全天', '到 02:00'])
  })
  it('homeCalendarText', () => {
    const today = [ev({ id: 'a', title: '看牙医', time: '10:00', endTime: '11:00' }), ev({ id: 'b', title: '吃饭', time: '19:30', endTime: '21:00' })]
    expect(homeCalendarText(today, '2026-11-24', '12:00')).toBe('今天 2 件 · 19:30 吃饭')
    expect(homeCalendarText(today, '2026-11-24', '22:00')).toBe('今天 2 件 · 10:00 看牙医')
    expect(homeCalendarText([ev({ title: '妈妈生日', start: '2026-11-26', end: '2026-11-26' })], '2026-11-24', '12:00')).toBe('接下来：妈妈生日 · 周四')
    expect(homeCalendarText([ev({ start: '2027-01-26', end: '2027-01-26' })], '2026-11-24', '12:00')).toBe('没有安排')
    expect(homeCalendarText([], '2026-11-24', '12:00')).toBe('没有安排')
    // 全天的不抢下一件有时间的事
    const both = [ev({ id: 'b', title: '生日' }), ev({ id: 'a', title: '看牙医', time: '10:00', endTime: '11:00' })]
    expect(homeCalendarText(both, '2026-11-24', '08:00')).toBe('今天 2 件 · 10:00 看牙医')
    expect(homeCalendarText(both, '2026-11-24', '12:00')).toBe('今天 2 件 · 全天 生日')
  })
})
