import type { DayLog, Habit, Logs } from '../types'
import { addDays, dow } from './dates'

// 规则见 docs/2026-11-23-habits-design.md

export const isActive = (h: Habit, d: string) =>
  d >= h.start && !h.pauses.some((p) => p.from <= d && (p.to === null || d < p.to))

// 某天该不该做；每周 N 次的习惯不按天算，永远是 false
export function isDue(h: Habit, d: string) {
  if (!isActive(h, d)) return false
  if (h.schedule.type === 'daily') return true
  if (h.schedule.type === 'days') return h.schedule.days.includes(dow(d))
  return false
}

export type DayState = 'done' | 'partial' | 'skipped' | 'missed' | 'pending' | 'rest' | 'none'

export function dayState(h: Habit, logs: Logs, d: string, today: string): DayState {
  if (d > today || d < h.start) return 'none'
  const log = logs[d]
  if (log?.skip) return 'skipped'
  if (log && log.v >= h.target) return 'done'
  if (log && log.v > 0) return 'partial'
  if (!isActive(h, d)) return 'none'
  if (!isDue(h, d)) return 'rest'
  return d === today ? 'pending' : 'missed'
}

export type WeekState = 'achieved' | 'skipped' | 'missed' | 'pending' | 'none'

export function weekState(h: Habit, logs: Logs, monday: string, today: string): { count: number; state: WeekState } {
  const sunday = addDays(monday, 6)
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const count = days.filter((d) => d <= today && isActive(h, d) && (logs[d]?.v ?? 0) >= h.target).length
  const times = h.schedule.type === 'weekly' ? h.schedule.times : 7
  let state: WeekState
  if (count >= times) state = 'achieved'
  else if (monday > today || sunday < h.start) state = 'none'
  else if (sunday >= today) state = 'pending'
  // 开始那周、暂停过的周没达标，不算失败
  else if (days.some((d) => !isActive(h, d))) state = 'none'
  else if (days.some((d) => logs[d]?.skip)) state = 'skipped'
  else state = 'missed'
  return { count, state }
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

export function describe(h: Habit) {
  const s = h.schedule
  const when =
    s.type === 'daily' ? '每天'
    : s.type === 'days' ? '每周' + [...s.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEK[d]).join('、')
    : `每周 ${s.times} 次`
  if (h.kind === 'check') return when
  return s.type === 'daily' ? `每天 ${h.target} ${h.unit}` : `${when} · 每次 ${h.target} ${h.unit}`
}

// 用户自己输入的 emoji：只取第一个，组合 emoji（比如 🏋️‍♀️）保持完整；不是 emoji 就不要
export function firstEmoji(s: string) {
  const first = [...new Intl.Segmenter().segment(s.trim())][0]?.segment
  return first && /\p{Extended_Pictographic}/u.test(first) ? first : null
}

// Firestore 不接受 undefined，空字段干脆不写；什么都没有就删掉这天
export function buildLog(v: number, skip: boolean, note: string): DayLog | null {
  const n = note.trim()
  if (!v && !skip && !n) return null
  return { v, ...(skip && { skip: true }), ...(n && { note: n }) }
}

// 每个习惯每年一份记录，合并成一个习惯一份
export function groupLogs(docs: { habitId: string; days?: Logs }[]) {
  const out: Record<string, Logs> = {}
  for (const d of docs) out[d.habitId] = { ...out[d.habitId], ...d.days }
  return out
}
