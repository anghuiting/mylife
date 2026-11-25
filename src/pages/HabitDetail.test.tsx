import { renderToString } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { Habit } from '../types'
import DaySheet from './DaySheet'
import HabitDetail from './HabitDetail'

vi.mock('../store', () => ({ deleteHabit: vi.fn(), pauseHabit: vi.fn(), resumeHabit: vi.fn(), setDayLog: vi.fn() }))

// 喝水今天从每天 8 杯改成 6 杯：以前的天照旧按 8 杯看
const today = '2026-11-25'
const water: Habit = {
  id: 'h', name: '喝水', emoji: '💧', category: null, kind: 'count', target: 6, unit: '杯', schedule: { type: 'daily' }, start: '2026-11-01', pauses: [], createdAt: 1,
  past: { '2026-11-24': { schedule: { type: 'daily' }, target: 8 } },
}

it('记录清单：以前的天按那天的目标（7/8 杯没打勾），今天按现在的', () => {
  const html = renderToString(<HabitDetail habit={water} logs={{ '2026-11-18': { v: 7 }, [today]: { v: 6 } }} cats={[]} today={today} onBack={() => {}} />)
  expect(html).toContain('7/8 杯')
  expect(html).not.toContain('7/6')
  expect(html).toContain('6/6 杯 ✓')
})

// 拿掉 React 在几段文字之间放的 <!-- -->
const text = (html: string) => html.replaceAll('<!-- -->', '')

it('改某一天：写那天的目标', () => {
  expect(text(renderToString(<DaySheet habit={water} date="2026-11-18" log={{ v: 7 }} today={today} onClose={() => {}} />))).toContain('/ 8 杯')
  expect(text(renderToString(<DaySheet habit={water} date={today} log={{ v: 6 }} today={today} onClose={() => {}} />))).toContain('/ 6 杯')
})
