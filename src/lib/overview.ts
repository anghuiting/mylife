// 首页总览：每一块从模块读到的资料现场算，用模块自己的函数，数字和模块里一样；没有资料的就不出现
import type { Entry, Goal, Habit, Logs, Meal, Module, Recipe, Task, Tx, WellDay } from '../types'
import { calendarDays, type CalData, type CalItem, type Source } from './calendar'
import { addDays, toISO } from './dates'
import { budgetUse, formatMoney, monthSummary } from './finance'
import { dueOf } from './goals'
import { rate, todayList } from './habits'
import { entryTitle, MOODS, onThisDay } from './journal'
import { mealName, mealsByDay, slotName } from './meals'
import { buckets } from './tasks'
import { dayMood, formatDuration, sleepMinutes } from './wellness'

// ---------- 今天 ----------

export type TodayTask = { task: Task; tag: string }

// 今天的在前（重要的先），再列过期的；最多 3 件，其他的算「还有几件」
export function todayTasks(tasks: Task[], today: string): { list: TodayTask[]; more: number } {
  const b = buckets(tasks, today)
  const all = [...b.today.map((task) => ({ task, late: false })), ...b.overdue.map((task) => ({ task, late: true }))]
  const list = all.slice(0, 3).map(({ task, late }) => ({ task, tag: [task.important && '重要', late && '过期'].filter(Boolean).join(' · ') }))
  return { list, more: all.length - list.length }
}

// 今天花了多少（分）：支出减退款，不会是负的
export function todaySpend(txs: Tx[], today: string) {
  return Math.max(monthSummary(txs.filter((t) => t.date === today), today.slice(0, 7)).spend, 0)
}

// 习惯：完成几个、还没做的 emoji（跳过的不算；每周 N 次这周已经达成的算做完）
export function habitsToday(habits: Habit[], logs: Record<string, Logs>, today: string) {
  const t = todayList(habits, logs, today)
  if (!t.total) return null
  const left = t.due.filter((i) => i.state !== 'done' && i.state !== 'skipped' && !i.week?.achieved).map((i) => i.habit.emoji)
  return { done: t.done, total: t.total, left }
}

// 身心：心情和睡多久，有哪个写哪个
export function bodyToday(days: Record<string, WellDay>, entries: Entry[], today: string): string | null {
  const mood = dayMood(today, days, entries)
  const sleep = days[today] ? sleepMinutes(days[today].sleep) : null
  const parts = [mood && `心情${MOODS[mood - 1].name}`, sleep !== null && `睡 ${formatDuration(sleep)}`].filter(Boolean)
  if (!parts.length) return null
  return `${mood ? MOODS[mood - 1].emoji : '🌙'} ${parts.join(' · ')}`
}

// 日历上的一项写成一行：有时间的事件前面写时间；跨日的写几天或第几天；其他来源加上小字
export function brief(i: CalItem) {
  if (i.source !== 'event') return `${i.emoji} ${i.title}${i.sub ? ` · ${i.sub}` : ''}`
  const days = i.days > 1 ? (i.dayN === 1 ? ` · ${i.days} 天` : ` · 第 ${i.dayN} 天`) : ''
  return `${i.from ? `${i.from} ` : ''}${i.emoji} ${i.title}${days}`
}

// 今天那张卡片里的日历：只放事件、记账、目标、收藏（任务、习惯、身心另外一行）；最多 4 个
const TODAY_HIDDEN = new Set<Source>(['task', 'meal', 'journal', 'health', 'habit'])

export function todayCalendar(d: CalData, today: string): { items: CalItem[]; more: number } {
  const all = calendarDays(d, today, today, TODAY_HIDDEN).get(today) ?? []
  return { items: all.slice(0, 4), more: Math.max(all.length - 4, 0) }
}

// 今天的餐单：「午餐 番茄炒蛋 · 晚餐 咖喱面」
export function mealsToday(meals: Meal[], recipes: Recipe[], today: string): string | null {
  const list = mealsByDay(meals, today, today).get(today)?.filter((m) => m.status !== 'skipped')
  if (!list?.length) return null
  const byId = new Map(recipes.map((r) => [r.id, r]))
  return list.map((m) => `${slotName(m.slot)} ${mealName(m, byId).title}`).join(' · ')
}

// ---------- 接下来 7 天 ----------

export type DayGroup = { date: string; items: CalItem[]; more: number }

// 明天起 7 天：日历上的事（日记、健康、习惯都是过去的事，不放）；跨日事件只放第一天；每天最多 4 项
const NOT_AHEAD = new Set<Source>(['meal', 'journal', 'health', 'habit'])

export function nextDays(d: CalData, today: string): DayGroup[] {
  const out: DayGroup[] = []
  for (const [date, list] of calendarDays(d, addDays(today, 1), addDays(today, 7), NOT_AHEAD)) {
    const items = list.filter((i) => i.dayN === 1)
    if (items.length) out.push({ date, items: items.slice(0, 4), more: Math.max(items.length - 4, 0) })
  }
  return out
}

// ---------- 我的目标 ----------

// 进行中的，截止日近的在前，没有截止日的放最后；最多 3 个
export function topGoals(goals: Goal[]): Goal[] {
  const due = (g: Goal) => dueOf(g) ?? '9999'
  return goals.filter((g) => g.status === 'doing').sort((a, b) => due(a).localeCompare(due(b))).slice(0, 3)
}

// ---------- 本月 ----------

export type Stat = { key: 'spend' | 'income' | 'tasks' | 'habits' | 'journal' | 'exercise'; label: string; value: string; sub: string; page: Module }

// 还没读到（null / undefined）的资料，那几格就不放，不会先显示一个错的数字
type MonthInput = { today: string; budget: number | null; txs?: Tx[] | null; tasks?: Task[] | null; habits?: Habit[] | null; logs?: Record<string, Logs> | null; entries?: Entry[] | null; days?: Record<string, WellDay> | null }

// 是 0 或算不出来的格子不放（「0%」也不放）
export function monthStats({ today, txs, budget, tasks, habits, logs, entries, days }: MonthInput): Stat[] {
  const month = today.slice(0, 7)
  const out: Stat[] = []
  if (txs) {
    const { spend, income } = monthSummary(txs, month)
    const used = budget ? budgetUse(spend, budget).pct : 0
    if (spend > 0) out.push({ key: 'spend', label: '支出', value: formatMoney(spend), sub: used ? `预算用了 ${used}%` : '', page: 'finance' })
    if (income > 0) out.push({ key: 'income', label: '收入', value: formatMoney(income), sub: '', page: 'finance' })
  }
  const done = tasks?.filter((t) => t.status === 'done' && t.closedAt && toISO(new Date(t.closedAt)).startsWith(month)).length
  if (done) out.push({ key: 'tasks', label: '完成任务', value: `${done} 件`, sub: '', page: 'tasks' })
  const rates = habits && logs ? habits.map((h) => rate(h, logs[h.id] ?? {}, `${month}-01`, today, today)).filter((r): r is number => r !== null) : []
  const avg = rates.length ? Math.round((rates.reduce((s, r) => s + r, 0) / rates.length) * 100) : 0
  if (avg) out.push({ key: 'habits', label: '习惯完成率', value: `${avg}%`, sub: '', page: 'habits' })
  const written = entries?.filter((e) => e.date.startsWith(month)).length
  if (written) out.push({ key: 'journal', label: '日记', value: `${written} 篇`, sub: '', page: 'journal' })
  const moves = Object.entries(days ?? {}).filter(([d]) => d.startsWith(month)).flatMap(([, x]) => x.exercise)
  if (moves.length) out.push({ key: 'exercise', label: '运动', value: `${moves.length} 次`, sub: `共 ${formatDuration(moves.reduce((s, x) => s + x.minutes, 0))}`, page: 'wellness' })
  return out
}

// ---------- 那年今天 ----------

export function lookBack(entries: Entry[], today: string) {
  return onThisDay(entries, today)
    .slice(0, 3)
    .map(({ entry }) => ({ entry, year: entry.date.slice(0, 4), title: entryTitle(entry) }))
}
