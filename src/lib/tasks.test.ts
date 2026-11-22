import { describe, expect, it } from 'vitest'
import type { Task } from '../types'
import { addMonths, dateLabel } from './dates'
import { buckets, nextAfter } from './tasks'

describe('addMonths', () => {
  it('月底日期在短月份取最后一天', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
  })
})

describe('nextAfter', () => {
  it('今天完成的重复任务排到下一次', () => {
    expect(nextAfter('2026-11-22', 'daily', '2026-11-22')).toBe('2026-11-23')
    expect(nextAfter('2026-11-22', 'weekly', '2026-11-22')).toBe('2026-11-29')
    expect(nextAfter('2026-11-22', 'monthly', '2026-11-22')).toBe('2026-12-22')
    expect(nextAfter('2024-02-29', 'yearly', '2024-02-29')).toBe('2025-02-28')
  })
  it('过期很久的任务跳到今天之后，不会生成一串过期任务', () => {
    expect(nextAfter('2026-11-10', 'daily', '2026-11-22')).toBe('2026-11-23')
    expect(nextAfter('2026-08-31', 'monthly', '2026-11-22')).toBe('2026-11-30')
  })
  it('提前完成未来的任务，从原日期往后排', () => {
    expect(nextAfter('2026-11-30', 'weekly', '2026-11-22')).toBe('2026-12-07')
  })
})

describe('dateLabel', () => {
  it('近的日期用今天/明天/昨天/周几，远的用月日', () => {
    expect(dateLabel('2026-11-22', '2026-11-22')).toBe('今天')
    expect(dateLabel('2026-11-23', '2026-11-22')).toBe('明天')
    expect(dateLabel('2026-11-21', '2026-11-22')).toBe('昨天')
    expect(dateLabel('2026-11-19', '2026-11-22')).toBe('周四')
    expect(dateLabel('2026-12-03', '2026-11-22')).toBe('12月3日')
    expect(dateLabel('2027-01-03', '2026-11-22')).toBe('2027年1月3日')
  })
})

const t = (p: Partial<Task>): Task => ({
  id: Math.random().toString(), title: '', notes: '', date: null, someday: false, repeat: 'none',
  category: null, important: false, status: 'open', closedAt: null, createdAt: 0, ...p,
})

describe('buckets', () => {
  const today = '2026-11-22'
  const noon = new Date(2026, 10, 22, 12).getTime()
  const b = buckets([
    t({ id: 'old', date: '2026-11-20' }),
    t({ id: 'now', date: today }),
    t({ id: 'later', date: '2026-11-25' }),
    t({ id: 'inbox' }),
    t({ id: 'some', someday: true }),
    t({ id: 'did', date: today, status: 'done', closedAt: noon }),
    t({ id: 'nope', date: '2026-11-20', status: 'cancelled', closedAt: noon }),
  ], today)
  const ids = (l: Task[]) => l.map((x) => x.id)

  it('每个任务只出现在对应的视图里', () => {
    expect(ids(b.overdue)).toEqual(['old'])
    expect(ids(b.today)).toEqual(['now'])
    expect(ids(b.doneToday)).toEqual(['did'])
    expect(ids(b.upcoming)).toEqual(['later'])
    expect(ids(b.inbox)).toEqual(['inbox'])
    expect(ids(b.someday)).toEqual(['some'])
    expect(ids(b.finished).sort()).toEqual(['did', 'nope'])
  })
  it('重要的排在前面', () => {
    const r = buckets([t({ id: 'a', date: today, createdAt: 1 }), t({ id: 'b', date: today, createdAt: 2, important: true })], today)
    expect(ids(r.today)).toEqual(['b', 'a'])
  })
})
