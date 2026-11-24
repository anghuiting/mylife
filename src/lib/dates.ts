// 日期一律用本地日期字符串 'YYYY-MM-DD'，避免时区把日期算错一天

const pad = (n: number) => String(n).padStart(2, '0')

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function fromISO(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const todayISO = () => toISO(new Date())

// 'HH:MM' ↔ 离 00:00 几分钟
export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const clock = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`

// 现在几点 'HH:MM'（当地时间）
export const nowTime = () => {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 每分钟看一下日期变了没有（App 一直开着过了午夜）；返回停止的函数
export function watchToday(onChange: (today: string) => void) {
  let last = todayISO()
  const id = setInterval(() => {
    const now = todayISO()
    if (now !== last) onChange((last = now))
  }, 60_000)
  return () => clearInterval(id)
}

export function addDays(s: string, n: number) {
  const d = fromISO(s)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

// 月底日期在短月份里取当月最后一天，比如 1/31 → 2/28
export function addMonths(s: string, n: number) {
  const d = fromISO(s)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, last))
  return toISO(d)
}

// 往前数 back 个月的那个月 1 号（先回到 1 号再算，月底不会多算一个月）
export const monthStart = (s: string, back: number) => addMonths(s.slice(0, 8) + '01', -back)

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

export const weekday = (s: string) => '周' + WEEK[fromISO(s).getDay()]

// 给人看的日期：今天 / 明天 / 昨天 / 一周内用周几 / 再远用月日
export function dateLabel(s: string, today = todayISO()) {
  const diff = Math.round((fromISO(s).getTime() - fromISO(today).getTime()) / 864e5)
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === -1) return '昨天'
  if (Math.abs(diff) < 7) return weekday(s)
  const d = fromISO(s)
  const md = `${d.getMonth() + 1}月${d.getDate()}日`
  return d.getFullYear() === fromISO(today).getFullYear() ? md : `${d.getFullYear()}年${md}`
}

export const dow = (s: string) => fromISO(s).getDay()

// 一周从周一开始
export const mondayOf = (s: string) => addDays(s, -((dow(s) + 6) % 7))

// 月份 'YYYY-MM'
// 两个日期差几天（to 比 from 晚是正数）
export const daysBetween = (from: string, to: string) => Math.round((fromISO(to).getTime() - fromISO(from).getTime()) / 864e5)

export const daysInMonth = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()

export const shiftMonth = (month: string, n: number) => addMonths(month + '-01', n).slice(0, 7)
