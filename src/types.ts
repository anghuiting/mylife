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
