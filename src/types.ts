export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

export type Task = {
  id: string
  title: string
  notes: string
  date: string | null // 'YYYY-MM-DD'，本地日期；null 表示在收件箱或以后再说
  someday: boolean
  repeat: Repeat
  category: string | null
  important: boolean
  status: 'open' | 'done' | 'cancelled'
  closedAt: number | null // 完成或取消的时间（毫秒）
  nextId?: string | null // 重复任务完成时生成的下一次，撤销完成时用来删掉它
  createdAt: number
}

export type Category = { name: string; color: string }

export type HabitKind = 'check' | 'count' | 'duration'

export type Schedule =
  | { type: 'daily' }
  | { type: 'days'; days: number[] } // 0=周日 … 6=周六
  | { type: 'weekly'; times: number } // 每周 N 次，哪天都行

export type Pause = { from: string; to: string | null } // [from, to) 不算；to 为 null 表示正在暂停

export type Habit = {
  id: string
  name: string
  emoji: string
  category: string | null
  kind: HabitKind
  target: number // 每天目标；check 固定为 1
  unit: string
  schedule: Schedule
  start: string // 'YYYY-MM-DD'，从这天开始算
  pauses: Pause[]
  createdAt: number
}

export type DayLog = { v: number; skip?: boolean; note?: string }

export type Logs = Record<string, DayLog> // 一个习惯：'YYYY-MM-DD' → 当天记录
