// 目标的规则；设计见 docs/2026-11-24-goals-design.md
import type { Goal, GoalLevel, GoalLog, GoalProgress, GoalStatus, Habit, LinkBy, Logs, Milestone, SavingGoal, Task } from '../types'
import { daysBetween, daysInMonth, toISO } from './dates'
import { formatMoney, saved } from './finance'
import { rate } from './habits'
import type { FieldWrite } from './sync'

export const LEVELS: [GoalLevel, string][] = [['life', '人生'], ['year', '年度'], ['month', '月度']]
export const isOpen = (g: Goal) => g.status === 'todo' || g.status === 'doing' || g.status === 'paused'

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)

// 里程碑按 order 排（一样时按 id）
export const milestoneList = (g: Goal): (Milestone & { id: string })[] =>
  Object.entries(g.milestones)
    .map(([id, m]) => ({ ...m, id }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))

// 关联来源：从已经读到的任务、习惯、存钱目标里现场筛，目标里不另外存
export type Links = { tasks: Task[]; habits: Habit[]; logs: Record<string, Logs>; savings: SavingGoal[]; today: string }

export const LINK_BY: [LinkBy, string, string][] = [
  ['tasks', '任务', '完成几件算几成，取消的不算。重复的事（例如每周跑步）建议做成习惯来算'],
  ['habits', '习惯', '关联习惯从目标开始那天到今天的完成率，几个就取平均'],
  ['savings', '存钱', '关联存钱目标的已存金额 ÷ 目标金额，几个就加总'],
]

// 任务按日期排（没日期的在后），一样时先建的在前；习惯、存钱目标按建立时间
const byTask = (a: Task, b: Task) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.createdAt - b.createdAt
const byCreated = (a: { createdAt: number }, b: { createdAt: number }) => a.createdAt - b.createdAt

// 属于这个目标的任务（取消的不算）、习惯、存钱目标
export function linkedTo(g: Goal, l: Links) {
  return {
    tasks: l.tasks.filter((t) => t.goalId === g.id && t.status !== 'cancelled').sort(byTask),
    habits: l.habits.filter((h) => h.goalId === g.id).sort(byCreated),
    savings: l.savings.filter((s) => s.goalId === g.id).sort(byCreated),
  }
}

// 可以拿来关联的：还没完成的任务（已经关联的也列出，可以解除；取消的不列）、全部习惯、全部存钱目标
export function linkCandidates(g: Goal, l: Links) {
  return {
    tasks: l.tasks.filter((t) => t.status !== 'cancelled' && (t.status === 'open' || t.goalId === g.id)).sort(byTask),
    habits: [...l.habits].sort(byCreated),
    savings: [...l.savings].sort(byCreated),
  }
}

// 选「属于哪个目标」的清单：进行中的，加上现在选着的那个（就算已经完成）；回收站里的本来就读不到
export const pickableGoals = (goals: Goal[], current: string | null | undefined) => goals.filter((g) => isOpen(g) || g.id === current)

// 目标期间开始的那天：年度 1 月 1 日、月度 1 号；人生没有
const periodStart = (g: Goal) => (g.level === 'year' && g.period ? `${g.period}-01-01` : g.level === 'month' && g.period ? `${g.period}-01` : null)

// 关联习惯的完成率：从「目标建立那天、期间开始」比较晚的那天，算到「今天、截止日、结束那天」比较早的那天；没有可算的天是 null
export function habitRateFor(g: Goal, h: Habit, l: Links) {
  const from = [toISO(new Date(g.createdAt)), periodStart(g) ?? ''].sort().pop()!
  const to = [l.today, dueOf(g) ?? '9999', isOpen(g) ? '9999' : closedOn(g) || '9999'].sort()[0]
  return from > to ? null : rate(h, l.logs[h.id] ?? {}, from, to, l.today)
}

// 0–1；还没关联或关联的都删掉了是 0
export function linkedProgress(g: Goal, by: LinkBy, l: Links) {
  const x = linkedTo(g, l)
  if (by === 'tasks') return x.tasks.length ? x.tasks.filter((t) => t.status === 'done').length / x.tasks.length : 0
  if (by === 'habits') {
    const rates = x.habits.map((h) => habitRateFor(g, h, l)).filter((r): r is number => r !== null)
    return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : 0
  }
  const target = x.savings.reduce((n, s) => n + s.target, 0)
  return target > 0 ? clamp01(x.savings.reduce((n, s) => n + saved(s), 0) / target) : 0
}

// 进度满了要不要问「标为完成吗」：按习惯算的不问（完成率是坚持得怎么样，不是做完了）
export const suggestsFinish = (g: Goal, l: Links) => isOpen(g) && !(g.progress.type === 'linked' && g.progress.by === 'habits') && progressOf(g, l) >= 1

// 编辑面板里进度那一栏的写法：换了方式整份换（手动的从现在的进度开始）；
// 数字方式没换只写改过的起点、目标、单位（另一台设备更新的「现在」不会被盖掉）；关联方式没换只写 by
export type ProgressForm = { kind: GoalProgress['type']; by: LinkBy; start: number | null; target: number | null; unit: string }
export function progressEdit(goal: Goal, f: ProgressForm, links?: Links): FieldWrite[] {
  const p = goal.progress
  if (f.kind !== p.type || !goal.id) {
    const next: GoalProgress =
      f.kind === 'number' ? { type: 'number', start: f.start!, current: f.start!, target: f.target!, unit: f.unit }
      : f.kind === 'manual' ? { type: 'manual', pct: Math.round(progressOf(goal, links) * 100) }
      : f.kind === 'linked' ? { type: 'linked', by: f.by }
      : { type: 'milestones' }
    return [{ path: ['progress'], value: next }]
  }
  if (p.type === 'linked') return f.by !== p.by ? [{ path: ['progress', 'by'], value: f.by }] : []
  if (p.type !== 'number') return []
  const fields: [string, unknown, unknown][] = [['start', f.start, p.start], ['target', f.target, p.target], ['unit', f.unit, p.unit]]
  return fields.filter(([, now, was]) => now !== was).map(([k, now]) => ({ path: ['progress', k], value: now }))
}

// 0–1；数字目标可以往下减（体重 72 → 65）；关联的要给来源，没给当作 0
export function progressOf(g: Goal, links?: Links) {
  const p = g.progress
  if (p.type === 'linked') return links ? linkedProgress(g, p.by, links) : 0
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
export function progressText(g: Goal, links?: Links) {
  const p = g.progress
  if (p.type === 'linked') {
    if (!links) return ''
    const x = linkedTo(g, links)
    if (p.by === 'tasks') return x.tasks.length ? `任务 ${x.tasks.filter((t) => t.status === 'done').length} / ${x.tasks.length} 件` : '还没有关联任务'
    if (p.by === 'habits') return x.habits.length ? `${x.habits.length} 个习惯的完成率` : '还没有关联习惯'
    return x.savings.length ? `已存 ${formatMoney(x.savings.reduce((n, s) => n + saved(s), 0))} / ${formatMoney(x.savings.reduce((n, s) => n + s.target, 0))}` : '还没有关联存钱目标'
  }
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
