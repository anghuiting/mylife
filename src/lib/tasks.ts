import type { Repeat, Task } from '../types'
import { addDays, addMonths, toISO } from './dates'

// 从 date 往后第 k 次（每次都从原日期算，月底不会越算越早）；日历的重复事件也用
export function step(date: string, repeat: Exclude<Repeat, 'none'>, k: number) {
  if (repeat === 'daily') return addDays(date, k)
  if (repeat === 'weekly') return addDays(date, 7 * k)
  if (repeat === 'monthly') return addMonths(date, k)
  return addMonths(date, 12 * k)
}

// 重复任务完成后的下一次日期：从原日期往后数，取第一个在今天之后的
// （每次都从原日期算，月底日期不会越算越早）
export function nextAfter(date: string, repeat: Exclude<Repeat, 'none'>, today: string) {
  for (let k = 1; ; k++) {
    const d = step(date, repeat, k)
    if (d > today) return d
  }
}

const importantFirst = (a: Task, b: Task) => Number(b.important) - Number(a.important) || a.createdAt - b.createdAt
const byDate = (a: Task, b: Task) => a.date!.localeCompare(b.date!) || importantFirst(a, b)

// 把任务分到各个视图
export function buckets(tasks: Task[], today: string) {
  const open = tasks.filter((t) => t.status === 'open')
  return {
    overdue: open.filter((t) => t.date && t.date < today).sort(byDate),
    today: open.filter((t) => t.date === today).sort(importantFirst),
    doneToday: tasks.filter((t) => t.status === 'done' && t.closedAt && toISO(new Date(t.closedAt)) === today),
    upcoming: open.filter((t) => t.date && t.date > today).sort(byDate),
    inbox: open.filter((t) => !t.date && !t.someday).sort(importantFirst),
    someday: open.filter((t) => !t.date && t.someday).sort(importantFirst),
    finished: tasks.filter((t) => t.status !== 'open').sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0)),
  }
}
