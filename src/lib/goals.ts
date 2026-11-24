// 目标的规则；设计见 docs/2026-11-24-goals-design.md
import type { Goal, GoalLevel, GoalLog, GoalStatus } from '../types'
import { daysInMonth, fromISO } from './dates'

export const LEVELS: [GoalLevel, string][] = [['life', '人生'], ['year', '年度'], ['month', '月度']]
export const isOpen = (g: Goal) => g.status === 'todo' || g.status === 'doing' || g.status === 'paused'

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)

// 0–1；数字目标可以往下减（体重 72 → 65）
export function progressOf(g: Goal) {
  const p = g.progress
  if (p.type === 'manual') return clamp01(p.pct / 100)
  if (p.type === 'number') return p.target === p.start ? 0 : clamp01((p.current - p.start) / (p.target - p.start))
  return g.milestones.length ? g.milestones.filter((m) => m.done).length / g.milestones.length : 0
}

// 截止日：没填时年度 / 月度用那一年 / 那个月的最后一天
export function dueOf(g: Goal): string | null {
  if (g.due) return g.due
  if (g.level === 'year' && g.period) return `${g.period}-12-31`
  if (g.level === 'month' && g.period) return `${g.period}-${String(daysInMonth(g.period)).padStart(2, '0')}`
  return null
}

export const daysLeft = (due: string, today: string) => Math.round((fromISO(due).getTime() - fromISO(today).getTime()) / 864e5)

export function periodLabel(g: Goal) {
  if (g.level === 'year') return `年度 · ${g.period}`
  if (g.level === 'month' && g.period) return `月度 · ${g.period.slice(0, 4)}年${Number(g.period.slice(5))}月`
  return '人生'
}

export const defaultPeriod = (level: GoalLevel, today: string) => (level === 'year' ? today.slice(0, 4) : level === 'month' ? today.slice(0, 7) : null)

export type GoalFilter = 'open' | GoalLevel | 'done'

// 进行中 = 未开始、进行中、暂停，按截止日排（没有截止日的在最后）；已完成 = 完成和取消，最近的在前
export function filterGoals(goals: Goal[], f: GoalFilter) {
  const due = (g: Goal) => dueOf(g) ?? '9999'
  if (f === 'done') return goals.filter((g) => !isOpen(g)).sort((a, b) => b.updatedAt - a.updatedAt)
  return goals.filter((g) => isOpen(g) && (f === 'open' || g.level === f)).sort((a, b) => due(a).localeCompare(due(b)) || a.createdAt - b.createdAt)
}

export const nextMilestone = (g: Goal) => g.milestones.find((m) => !m.done) ?? null

// 卡片上的进度说明（手动的只看百分比）
export function progressText(g: Goal) {
  const p = g.progress
  if (p.type === 'number') return `${p.start} → ${p.target} ${p.unit}`.trim() + `，现在 ${p.current}`
  if (p.type === 'milestones') return `里程碑 ${g.milestones.filter((m) => m.done).length} / ${g.milestones.length}`
  return ''
}

// 每种状态能做的事：[按钮文字, 改成的状态]
export function actionsFor(s: GoalStatus): [string, GoalStatus][] {
  if (s === 'done' || s === 'cancelled') return [['重新打开', 'doing']]
  return [[s === 'todo' ? '开始' : s === 'paused' ? '恢复' : '暂停', s === 'doing' ? 'paused' : 'doing'], ['完成', 'done'], ['取消', 'cancelled']]
}

// 改状态时记下的文字
export const STATUS_LOG: Record<GoalStatus, string> = { todo: '改成未开始', doing: '开始', paused: '暂停', done: '完成 🎉', cancelled: '取消' }

export function goalLog(kind: GoalLog['kind'], date: string, id: string, p: { value?: number; status?: GoalStatus; note: string }): GoalLog {
  return { id, date, kind, value: p.value ?? null, status: p.status ?? null, note: p.note }
}

// 首页格子：进行中几个；30 天内有到期的，说最近的还有几天
export function homeGoalText(goals: Goal[], today: string) {
  const open = goals.filter(isOpen)
  if (!open.length) return '写下一个目标'
  const soon = open
    .map((g) => dueOf(g))
    .filter((d): d is string => !!d && d >= today)
    .map((d) => daysLeft(d, today))
    .filter((n) => n <= 30)
  const near = soon.length ? Math.min(...soon) : null
  return `进行中 ${open.length} 个${near === null ? '' : near === 0 ? ' · 今天到期' : ` · 最近：${near} 天后`}`
}
