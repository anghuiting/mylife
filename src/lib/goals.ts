// 目标的规则；设计见 docs/2026-11-24-goals-design.md
import type { Goal, GoalLevel, GoalLog, GoalStatus, Milestone } from '../types'
import { daysBetween, daysInMonth } from './dates'

export const LEVELS: [GoalLevel, string][] = [['life', '人生'], ['year', '年度'], ['month', '月度']]
export const isOpen = (g: Goal) => g.status === 'todo' || g.status === 'doing' || g.status === 'paused'

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)

// 里程碑按 order 排（一样时按 id）
export const milestoneList = (g: Goal): (Milestone & { id: string })[] =>
  Object.entries(g.milestones)
    .map(([id, m]) => ({ ...m, id }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))

// 0–1；数字目标可以往下减（体重 72 → 65）
export function progressOf(g: Goal) {
  const p = g.progress
  if (p.type === 'manual') return clamp01(p.pct / 100)
  if (p.type === 'number') return p.target === p.start ? 0 : clamp01((p.current - p.start) / (p.target - p.start))
  const ms = Object.values(g.milestones)
  return ms.length ? ms.filter((m) => m.done).length / ms.length : 0
}

// 截止日：没填时年度 / 月度用那一年 / 那个月的最后一天
export function dueOf(g: Goal): string | null {
  if (g.due) return g.due
  if (g.level === 'year' && g.period) return `${g.period}-12-31`
  if (g.level === 'month' && g.period) return `${g.period}-${String(daysInMonth(g.period)).padStart(2, '0')}`
  return null
}

export function periodLabel(g: Goal) {
  if (g.level === 'year') return `年度 · ${g.period}`
  if (g.level === 'month' && g.period) return `月度 · ${g.period.slice(0, 4)}年${Number(g.period.slice(5))}月`
  return '人生'
}

export const defaultPeriod = (level: GoalLevel, today: string) => (level === 'year' ? today.slice(0, 4) : level === 'month' ? today.slice(0, 7) : null)

// 换层级时尽量留着原来的年份：2027 年度 → 月度 = 2027 年的这个月；2027-03 月度 → 年度 = 2027
export function switchPeriod(to: GoalLevel, period: string | null, today: string) {
  const year = period && /^\d{4}/.test(period) ? period.slice(0, 4) : null
  if (to === 'year') return year ?? defaultPeriod('year', today)
  if (to === 'month') return year ? `${year}-${today.slice(5, 7)}` : defaultPeriod('month', today)
  return null
}

// 期间格式对不对：年度 4 位数字，月度 YYYY-01…12
export const validPeriod = (level: GoalLevel, period: string | null) =>
  level === 'life' || (level === 'year' ? /^\d{4}$/ : /^\d{4}-(0[1-9]|1[0-2])$/).test(period ?? '')

// 自己选的截止日不在年度 / 月度期间里（只提醒，不挡）
export const dueOutside = (level: GoalLevel, period: string | null, due: string | null) => !!due && level !== 'life' && !!period && !due.startsWith(period)

// 完成 / 取消的那天（最后一条改成完成或取消的记录）
export function closedOn(g: Goal) {
  const l = g.log.filter((x) => x.kind === 'status' && (x.status === 'done' || x.status === 'cancelled')).sort((a, b) => a.date.localeCompare(b.date)).pop()
  return l?.date ?? ''
}

export type GoalFilter = 'open' | GoalLevel | 'done'

// 进行中 = 未开始、进行中、暂停，按截止日排（没有截止日的在最后，一样时先建的在前）；已完成 = 完成和取消，最近结束的在前
export function filterGoals(goals: Goal[], f: GoalFilter) {
  const due = (g: Goal) => dueOf(g) ?? '9999'
  if (f === 'done') return goals.filter((g) => !isOpen(g)).sort((a, b) => closedOn(b).localeCompare(closedOn(a)) || b.createdAt - a.createdAt)
  return goals.filter((g) => isOpen(g) && (f === 'open' || g.level === f)).sort((a, b) => due(a).localeCompare(due(b)) || a.createdAt - b.createdAt)
}

export const nextMilestone = (g: Goal) => milestoneList(g).find((m) => !m.done) ?? null

// 卡片上的进度说明（手动的只看百分比）
export function progressText(g: Goal) {
  const p = g.progress
  if (p.type === 'number') return `${p.start} → ${p.target} ${p.unit}`.trim() + `，现在 ${p.current}`
  const ms = Object.values(g.milestones)
  if (p.type === 'milestones') return `里程碑 ${ms.filter((m) => m.done).length} / ${ms.length}`
  return ''
}

// 每种状态能做的事：[按钮文字, 改成的状态, 记录里的文字]
export function actionsFor(s: GoalStatus): [string, GoalStatus, string][] {
  const finish: [string, GoalStatus, string][] = [['完成', 'done', '完成 🎉'], ['取消', 'cancelled', '取消']]
  if (s === 'done' || s === 'cancelled') return [['重新打开', 'doing', '重新打开']]
  if (s === 'todo') return [['开始', 'doing', '开始'], ...finish]
  if (s === 'paused') return [['恢复', 'doing', '恢复'], ...finish]
  return [['暂停', 'paused', '暂停'], ...finish]
}

export function goalLog(kind: GoalLog['kind'], date: string, id: string, p: { value?: number; status?: GoalStatus; note: string }): GoalLog {
  return { id, date, kind, value: p.value ?? null, status: p.status ?? null, note: p.note }
}

// 记录：新的在前（同一天里后加的在前）
export const logNewestFirst = (g: Goal) => [...g.log].reverse().sort((a, b) => b.date.localeCompare(a.date))

// 首页格子：进行中几个；30 天内有到期的，说最近的还有几天（过了截止日的不提）
export function homeGoalText(goals: Goal[], today: string) {
  const open = goals.filter(isOpen)
  if (!open.length) return '写下一个目标'
  const soon = open
    .map((g) => dueOf(g))
    .filter((d): d is string => !!d && d >= today)
    .map((d) => daysBetween(today, d))
    .filter((n) => n <= 30)
  const near = soon.length ? Math.min(...soon) : null
  return `进行中 ${open.length} 个${near === null ? '' : near === 0 ? ' · 今天到期' : ` · 最近：${near} 天后`}`
}
