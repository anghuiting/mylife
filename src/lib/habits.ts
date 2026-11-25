import type { DayLog, Habit, HabitKind, HabitRule, Logs } from '../types'
import { addDays, addMonths, dow, mondayOf, monthStart } from './dates'
import type { FieldWrite } from './sync'
import { graphemes } from './text'
import { sameValue } from './wellness'

// 规则见 docs/2026-11-23-habits-design.md；改安排不改写过去见 docs/2026-11-25-review-timeline-health-design.md

// 某一天用哪套规则（安排和每天目标）：past 里第一个不早于那天的；没有就用现在的。
// 今天和以后一律用现在的：另一台设备的时钟快（例如在别的时区改的），past 可能有今天的 key
export function ruleOn(h: Habit, d: string, today?: string): Habit {
  if (today && d >= today) return h
  let key: string | null = null
  for (const k in h.past ?? {}) if (k >= d && (key === null || k < key)) key = k
  return key ? { ...h, ...h.past![key] } : h
}

const sundayOf = (d: string) => addDays(mondayOf(d), 6)
// 一整周用那周星期日的规则：是不是「每周 N 次」（这一周星期日还没到，用现在的）
const weeklyWeek = (h: Habit, d: string, today: string) => ruleOn(h, sundayOf(d), today).schedule.type === 'weekly'

// 改了安排或每天目标：把原来的记成「用到昨天」。今天才开始的不用记；
// 已经有昨天或以后的 key（今天改过一次，或时钟快的设备留下的）也不记，不然更早的天会改用这次的规则
export function ruleChange(h: Habit, next: HabitRule, today: string): FieldWrite | null {
  if (sameValue(h.schedule, next.schedule) && h.target === next.target) return null
  const key = addDays(today, -1)
  if (key < h.start || Object.keys(h.past ?? {}).some((k) => k >= key)) return null
  const value: HabitRule = { schedule: h.schedule, target: h.target }
  return { path: ['past', key], value }
}

export const isActive = (h: Habit, d: string) =>
  d >= h.start && !h.pauses.some((p) => p.from <= d && (p.to === null || d < p.to))

// 某天该不该做；每周 N 次的习惯不按天算，永远是 false
export function isDue(h: Habit, d: string, today?: string) {
  if (!isActive(h, d)) return false
  const { schedule } = ruleOn(h, d, today)
  if (schedule.type === 'daily') return true
  if (schedule.type === 'days') return schedule.days.includes(dow(d))
  return false
}

export type DayState = 'done' | 'partial' | 'skipped' | 'missed' | 'pending' | 'rest' | 'none'

export function dayState(h: Habit, logs: Logs, d: string, today: string): DayState {
  if (d > today || d < h.start) return 'none'
  const log = logs[d]
  if (log?.skip) return 'skipped'
  if (log && log.v >= ruleOn(h, d, today).target) return 'done'
  if (log && log.v > 0) return 'partial'
  if (!isActive(h, d)) return 'none'
  if (!isDue(h, d, today)) return 'rest'
  return d === today ? 'pending' : 'missed'
}

const timesOf = (h: Habit) => (h.schedule.type === 'weekly' ? h.schedule.times : 7)

export type WeekState = 'achieved' | 'skipped' | 'missed' | 'pending' | 'none'

export function weekState(h: Habit, logs: Logs, monday: string, today: string): { count: number; state: WeekState } {
  const sunday = addDays(monday, 6)
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const count = days.filter((d) => d <= today && isActive(h, d) && (logs[d]?.v ?? 0) >= ruleOn(h, d, today).target).length
  let state: WeekState
  if (count >= timesOf(ruleOn(h, sunday, today))) state = 'achieved'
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

// 用户自己输入的 emoji：取第一个 emoji，组合 emoji（比如 🏋️‍♀️、国旗、1️⃣）保持完整；没有 emoji 就不要
export function firstEmoji(s: string) {
  const isEmoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u
  return graphemes(s).find((g) => isEmoji.test(g)) ?? null
}

// 换记录方式时换成那种方式的默认目标；点已经选中的不动，免得把目标重置掉
export function switchKind<F extends Pick<Habit, 'kind' | 'target' | 'unit'>>(f: F, kind: HabitKind): F {
  if (kind === f.kind) return f
  if (kind === 'check') return { ...f, kind, target: 1, unit: '' }
  if (kind === 'duration') return { ...f, kind, target: 30, unit: '分钟' }
  return { ...f, kind, target: 1, unit: '次' }
}

// 补记了开始日期以前的某天，开始日期提前到那天；只是打开看看、清空、跳过或写备注都不算
export const newStart = (h: Habit, date: string, log: DayLog | null) => (log && log.v > 0 && date < h.start ? date : null)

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


// 连续从哪天算起：最近一次换了「按天 ↔ 每周 N 次」的第二天（单位不一样，接不起来）；只改目标、每天 ↔ 固定几天照算
function streakStart(h: Habit) {
  const weekly = h.schedule.type === 'weekly'
  let from = h.start
  for (const [k, r] of Object.entries(h.past ?? {})) {
    const after = addDays(k, 1)
    if ((r.schedule.type === 'weekly') !== weekly && after > from) from = after
  }
  return from
}

// 连续：只看该做的天（每周 N 次的看周）；休息、跳过、今天还没做完都不打断
export function streaks(h: Habit, logs: Logs, today: string) {
  let current = 0
  let longest = 0
  const hit = () => (longest = Math.max(longest, ++current))
  const start = streakStart(h)
  if (h.schedule.type === 'weekly') {
    for (let m = mondayOf(start); m <= today; m = addDays(m, 7)) {
      const s = weekState(h, logs, m, today).state
      if (s === 'achieved') hit()
      else if (s === 'missed') current = 0
    }
  } else {
    for (let d = start; d <= today; d = addDays(d, 1)) {
      if (!isDue(h, d, today)) continue
      const s = dayState(h, logs, d, today)
      if (s === 'done') hit()
      else if ((s === 'missed' || s === 'partial') && d !== today) current = 0
    }
  }
  return { current, longest }
}

// 当前连续：从今天往回数，遇到漏掉就停，不用从开始那天一路数过来
export function currentStreak(h: Habit, logs: Logs, today: string) {
  let n = 0
  const start = streakStart(h)
  if (h.schedule.type === 'weekly') {
    for (let m = mondayOf(today); m >= mondayOf(start); m = addDays(m, -7)) {
      const s = weekState(h, logs, m, today).state
      if (s === 'achieved') n++
      else if (s === 'missed') break
    }
    return n
  }
  for (let d = today; d >= start; d = addDays(d, -1)) {
    if (!isDue(h, d, today)) continue
    const s = dayState(h, logs, d, today)
    if (s === 'done') n++
    else if ((s === 'missed' || s === 'partial') && d !== today) break
  }
  return n
}

// 今天已经做到目标就从明天开始暂停，免得今天的打卡不算
export const pauseFrom = (h: Habit, logs: Logs, today: string) => ((logs[today]?.v ?? 0) >= h.target ? addDays(today, 1) : today)

export type Tally = {
  days: { done: number; due: number } // 按天算的那几周：该做的天（跳过的、今天还没做完的不算）和做到的天
  weeks: { achieved: number; counted: number; frac: number } // 每周 N 次的那几周：过完的周、达标的周、每周做到几成加起来
  last: { count: number; times: number } | null // 最后一个按周算的周（这一周还没过完也算）做了几次
}

// [from, to] 里每一周按它星期日的规则分成按周或按天：按周的看周一落在 [from, to] 的周，按天的看每一天
export function tally(h: Habit, logs: Logs, from: string, to: string, today: string): Tally {
  const t: Tally = { days: { done: 0, due: 0 }, weeks: { achieved: 0, counted: 0, frac: 0 }, last: null }
  const end = to < today ? to : today
  for (let d = from > h.start ? from : h.start; d <= end; d = addDays(d, 1)) {
    if (weeklyWeek(h, d, today) || !isDue(h, d, today)) continue
    const s = dayState(h, logs, d, today)
    if (s === 'skipped' || (d === today && s !== 'done')) continue
    if (s === 'done') t.days.done++
    t.days.due++
  }
  const first = mondayOf(from) === from ? from : addDays(mondayOf(from), 7)
  for (let m = first; m <= to; m = addDays(m, 7)) {
    if (!weeklyWeek(h, m, today)) continue
    const { count, state } = weekState(h, logs, m, today)
    const times = timesOf(ruleOn(h, addDays(m, 6), today))
    if (state !== 'none') t.last = { count, times }
    if (state === 'achieved' || state === 'missed') {
      t.weeks.frac += Math.min(count / times, 1)
      t.weeks.counted++
      if (state === 'achieved') t.weeks.achieved++
    }
  }
  return t
}

// 完成率 0–1；没有可算的天返回 null
export function rate(h: Habit, logs: Logs, from: string, to: string, today: string): number | null {
  const { days, weeks } = tally(h, logs, from, to, today)
  const n = days.due + weeks.counted
  return n ? (days.done + weeks.frac) / n : null
}

export function summary(h: Habit, logs: Logs, today: string) {
  const weekly = h.schedule.type === 'weekly'
  return {
    unit: weekly ? '周' : '天',
    ...streaks(h, logs, today),
    recentLabel: weekly ? '近 4 周' : '近 30 天',
    recent: rate(h, logs, weekly ? addDays(mondayOf(today), -21) : addDays(today, -29), today, today),
    all: rate(h, logs, weekly ? mondayOf(h.start) : h.start, today, today),
  }
}

// 近 12 周 / 近 12 个月，从早到晚，最后一个是现在
export function weeklyTrend(h: Habit, logs: Logs, today: string) {
  return Array.from({ length: 12 }, (_, i) => {
    const m = addDays(mondayOf(today), -7 * (11 - i))
    return rate(h, logs, m, addDays(m, 6), today)
  })
}

export function monthlyTrend(h: Habit, logs: Logs, today: string) {
  return Array.from({ length: 12 }, (_, i) => {
    const first = monthStart(today, 11 - i)
    return rate(h, logs, first, addDays(addMonths(first, 1), -1), today)
  })
}

export type Cell = { date: string; level: 0 | 1 | 2 | 3 | 4 | null; skipped: boolean }

function level(h: Habit, log: DayLog | undefined, s: DayState): Cell['level'] {
  if (s === 'done') return 4
  if (s === 'missed') return 0
  if (s !== 'partial') return null
  const r = log!.v / h.target // h 是那一天的规则
  return r < 1 / 3 ? 1 : r < 2 / 3 ? 2 : 3
}

// 过去 53 周，每列一周（周一到周日），最后一列是本周
export function heatmap(h: Habit, logs: Logs, today: string): Cell[][] {
  const first = addDays(mondayOf(today), -52 * 7)
  return Array.from({ length: 53 }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(first, w * 7 + i)
      const s = dayState(h, logs, date, today)
      return { date, level: level(ruleOn(h, date, today), logs[date], s), skipped: s === 'skipped' }
    }),
  )
}

export type TodayItem = { habit: Habit; state: DayState; log?: DayLog; week?: { count: number; times: number; achieved: boolean } }

export function todayList(habits: Habit[], logs: Record<string, Logs>, today: string) {
  const due: TodayItem[] = []
  const resting: Habit[] = []
  for (const h of [...habits].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!isActive(h, today)) continue
    const l = logs[h.id] ?? {}
    const item: TodayItem = { habit: h, state: dayState(h, l, today, today), log: l[today] }
    if (h.schedule.type === 'weekly') {
      const { count } = weekState(h, l, mondayOf(today), today)
      const times = timesOf(h) // 今天和这一周都用现在的规则
      item.week = { count, times, achieved: count >= times }
      due.push(item)
    } else if (isDue(h, today, today)) due.push(item)
    else resting.push(h)
  }
  const counted = due.filter((i) => i.state !== 'skipped')
  return { due, resting, done: counted.filter((i) => i.state === 'done' || i.week?.achieved).length, total: counted.length }
}
