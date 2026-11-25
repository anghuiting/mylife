import type { Entry, FinanceSettings, Habit, Logs, Mood, Task, Tx, WellDay } from '../types'
import { addDays, addMonths, daysInMonth, mondayOf, toISO } from './dates'
import { budgetFor, budgetUse, formatMoney, rangeCategorySpend, rangeSummary } from './finance'
import { rate, tally } from './habits'
import type { TLItem } from './timeline'
import { moodsByDate, sleepMinutes } from './wellness'

// 每周 / 每月 / 每年回顾（规则见 docs/2026-11-25-review-timeline-health-design.md 第 2 节）。
// 数字都用各模块原本的算法；没有资料的那一块不出现；不跟上一段比较

export type Kind = 'week' | 'month' | 'year'
export type Period = { kind: Kind; from: string; to: string; key: string }

// 包含 date 的那一段：周从星期一开始
export function periodOf(kind: Kind, date: string): Period {
  if (kind === 'week') {
    const from = mondayOf(date)
    return { kind, from, to: addDays(from, 6), key: `week:${from}` }
  }
  if (kind === 'month') {
    const m = date.slice(0, 7)
    return { kind, from: `${m}-01`, to: `${m}-${daysInMonth(m)}`, key: `month:${m}` }
  }
  const y = date.slice(0, 4)
  return { kind, from: `${y}-01-01`, to: `${y}-12-31`, key: `year:${y}` }
}

export const shiftPeriod = (p: Period, n: number) =>
  periodOf(p.kind, p.kind === 'week' ? addDays(p.from, 7 * n) : p.kind === 'month' ? addMonths(p.from, n) : addMonths(p.from, 12 * n))

// 一开始看哪一段：这一段刚开始没多少资料，先看上一段（周一到周三、每月 1–7 号、1 月 1–7 号）
export function startPeriod(kind: Kind, today: string): Period {
  const p = periodOf(kind, today)
  const early = kind === 'week' ? today <= addDays(p.from, 2) : kind === 'month' ? Number(today.slice(8)) <= 7 : today <= `${today.slice(0, 4)}-01-07`
  return early ? shiftPeriod(p, -1) : p
}

// 下一段已经开始了才能往后
export const hasNext = (p: Period, today: string) => shiftPeriod(p, 1).from <= today

const md = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日`

// 「11月16日 – 22日」；跨月「11月30日 – 12月6日」；不是今年的写年份
export function periodLabel(p: Period, today: string) {
  const y = p.from.slice(0, 4)
  if (p.kind === 'year') return `${y}年`
  if (p.kind === 'month') return `${y}年${Number(p.from.slice(5, 7))}月`
  const crossYear = p.to.slice(0, 4) !== y
  const from = (crossYear || y !== today.slice(0, 4) ? `${y}年` : '') + md(p.from)
  const to = crossYear ? `${p.to.slice(0, 4)}年${md(p.to)}` : p.to.slice(0, 7) === p.from.slice(0, 7) ? `${Number(p.to.slice(8))}日` : md(p.to)
  return `${from} – ${to}`
}

// 反思日记的标题和日期（还没过完的一段用今天）
export const reviewTitle = (p: Period, today: string) => (p.kind === 'week' ? `${periodLabel(p, today)} 一周回顾` : `${periodLabel(p, today)}回顾`)
export const reviewDate = (p: Period, today: string) => (p.to < today ? p.to : today)

export const QUESTIONS = ['做得好的事', '遇到的困难', '接下来最想做好的一件事']
export const reviewBody = () => QUESTIONS.map((q) => `${q}：\n`).join('\n')

// 这一段写过的反思：有好几篇（两台设备都写了）用最后改的
export const reviewEntry = (entries: Entry[], p: Period) =>
  entries.filter((e) => e.review === p.key).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null

// weekly：这一段是按「每周几次」算的那一周（周回顾达标时打 ✓），看那一周的安排，不是现在的
export type HabitLine = { habit: Habit; text: string; done: boolean; weekly: boolean }

export type ReviewData = { tasks: Task[]; habits: Habit[]; logs: Record<string, Logs>; txs: Tx[]; finance: FinanceSettings | null; entries: Entry[]; days: Record<string, WellDay>; highlights: TLItem[] }

export type Review = {
  tasks: Task[]
  spend: number
  income: number
  top: { category: string; spent: number }[]
  budgetPct: number | null
  habits: HabitLine[]
  journal: { count: number; week: (Mood | null)[] | null; moods: { mood: Mood; days: number }[] }
  body: { times: number; minutes: number; sleep: number | null; weight: { from: number; to: number } | null }
  highlights: TLItem[]
}

// 一个习惯这一段：按天的「6/7 天」；每周几次的在周回顾「2/3 次」（达标了只写「4 次」）、月 / 年「3/4 周」；这段里换过按天 ↔ 每周的写百分比
function habitLine(h: Habit, logs: Logs, p: Period, today: string): HabitLine | null {
  const t = tally(h, logs, p.from, p.to, today)
  if (p.kind === 'week' && t.last) {
    const { count, times } = t.last
    return { habit: h, text: count >= times ? `${count} 次` : `${count}/${times} 次`, done: count >= times, weekly: true }
  }
  const days = t.days.due > 0
  const weeks = t.weeks.counted > 0
  if (days && weeks) {
    const r = rate(h, logs, p.from, p.to, today) ?? 0
    return { habit: h, text: `${Math.round(r * 100)}%`, done: r === 1, weekly: false }
  }
  if (days) return { habit: h, text: `${t.days.done}/${t.days.due} 天`, done: t.days.done === t.days.due, weekly: false }
  if (weeks) return { habit: h, text: `${t.weeks.achieved}/${t.weeks.counted} 周`, done: t.weeks.achieved === t.weeks.counted, weekly: false }
  return null
}

const inRange = (d: string, p: Period) => d >= p.from && d <= p.to

// 「好事」：时间线里完成的那几类（日记、事件不算）
const GOOD = new Set<TLItem['kind']>(['goal', 'collection', 'recipe', 'saving'])

export function review(p: Period, d: ReviewData, today: string): Review {
  const tasks = d.tasks
    .filter((t) => t.status === 'done' && t.closedAt && inRange(toISO(new Date(t.closedAt)), p))
    .sort((a, b) => a.closedAt! - b.closedAt!)
  const { spend, income } = rangeSummary(d.txs, p.from, p.to)
  const total = p.kind === 'month' && d.finance ? budgetFor(d.finance, p.from.slice(0, 7)).total : null
  const pct = total ? budgetUse(spend, total).pct : 0
  const habits = d.habits.flatMap((h) => habitLine(h, d.logs[h.id] ?? {}, p, today) ?? [])

  const moodOf = moodsByDate(d.days, d.entries)
  const counts = new Map<Mood, number>()
  for (const [date, m] of Object.entries(moodOf)) if (inRange(date, p) && date <= today) counts.set(m, (counts.get(m) ?? 0) + 1)
  const journal = {
    count: d.entries.filter((e) => inRange(e.date, p)).length,
    week: p.kind === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(p.from, i)).map((x) => (x <= today ? (moodOf[x] ?? null) : null)) : null,
    moods: ([1, 2, 3, 4, 5] as Mood[]).filter((m) => counts.has(m)).map((mood) => ({ mood, days: counts.get(mood)! })),
  }

  const body: Review['body'] = { times: 0, minutes: 0, sleep: null, weight: null }
  const sleeps: number[] = []
  const weights: [string, number][] = []
  for (const [date, w] of Object.entries(d.days)) {
    if (!inRange(date, p)) continue
    body.times += w.exercise.length
    body.minutes += w.exercise.reduce((s, x) => s + x.minutes, 0)
    const m = sleepMinutes(w.sleep)
    if (m !== null) sleeps.push(m)
    if (w.weight !== null) weights.push([date, w.weight])
  }
  if (sleeps.length) body.sleep = Math.round(sleeps.reduce((s, x) => s + x, 0) / sleeps.length)
  weights.sort((a, b) => a[0].localeCompare(b[0]))
  if (weights.length >= 2) body.weight = { from: weights[0][1], to: weights[weights.length - 1][1] }

  return {
    tasks,
    spend,
    income,
    top: rangeCategorySpend(d.txs, p.from, p.to).slice(0, 3),
    budgetPct: pct || null,
    habits,
    journal,
    body,
    highlights: d.highlights.filter((x) => GOOD.has(x.kind) && inRange(x.date, p)).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

export const isEmpty = (r: Review) =>
  !r.tasks.length && !r.spend && !r.income && !r.habits.length && !r.journal.count && !r.journal.moods.length &&
  !r.body.times && r.body.sleep === null && !r.body.weight && !r.highlights.length

// 首页「回顾」那一行的小字：是 0 的不写
export const homeReviewText = (r: Review) =>
  [r.tasks.length && `完成 ${r.tasks.length} 件`, r.spend > 0 && `支出 ${formatMoney(r.spend)}`].filter(Boolean).join(' · ') || '看看这一段'
