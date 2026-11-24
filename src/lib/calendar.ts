import type { CalEvent, Repeat } from '../types'
import { addDays, clock, dateLabel, daysBetween, minutesOf, mondayOf, weekday } from './dates'
import { changes, type FieldWrite } from './sync'
import { step } from './tasks'

// 日历上的一项：某一天里的一段。现在只有事件，Sprint 5 会加任务、固定支出等来源
export type CalItem = {
  key: string // 同一天里唯一
  source: 'event'
  id: string
  occurrence: string // 这一次的开始日期（「只删这一次」要用）
  date: string // 出现在哪一天
  title: string
  emoji: string
  from: string | null // 这一天里几点开始；全天或从前一天接过来的是 null
  to: string | null // 这一天里几点结束；全天或接到下一天的是 null
  allDay: boolean
  dayN: number // 第几天，从 1 开始
  days: number // 共几天
  repeat: Repeat
}

type Every = Exclude<Repeat, 'none'>

// 重复的事一次最多几天：不能比重复间隔长，不然会叠在一起
const MAX_DAYS: Record<Every, number> = { daily: 1, weekly: 7, monthly: 28, yearly: 365 }
const EVERY: Record<Every, string> = { daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' }
// 每天、每周的间隔几天（算重复用，和上面的上限是两回事）
const GAP = { daily: 1, weekly: 7 }

// 有时间、结束在隔天 00:00 的，其实是到前一天的 24:00：最后一天算前一天，隔天不会多出一段
const endsAtMidnight = (e: Pick<CalEvent, 'start' | 'end' | 'time' | 'endTime'>) => e.time !== null && e.endTime === '00:00' && e.end > e.start
const lastDay = (e: Pick<CalEvent, 'start' | 'end' | 'time' | 'endTime'>) => (endsAtMidnight(e) ? addDays(e.end, -1) : e.end)
const year = (d: string) => Number(d.slice(0, 4))
const month = (d: string) => Number(d.slice(5, 7))

// 和 [from, to] 有重叠的每一次的开始日期。第 k 次一律从原本的 start 往后算（每月 31 号遇到小月放月底，下个月又回到 31 号）
export function occurrences(e: CalEvent, from: string, to: string): string[] {
  const len = daysBetween(e.start, lastDay(e))
  if (e.repeat === 'none') return e.start <= to && lastDay(e) >= from ? [e.start] : []
  const r = e.repeat
  // 直接跳到快要碰到 from 的那一次，不要从很多年前一次一次数
  let k = 0
  const gap = daysBetween(e.start, from) - len
  if (gap > 0) {
    if (r === 'daily' || r === 'weekly') k = Math.ceil(gap / GAP[r])
    else {
      const months = (year(from) - year(e.start)) * 12 + month(from) - month(e.start)
      k = Math.max(0, r === 'monthly' ? months - 2 : Math.floor(months / 12) - 2)
    }
  }
  const skips = new Set(e.skips ?? [])
  const out: string[] = []
  for (; ; k++) {
    const s = step(e.start, r, k)
    if (s > to || (e.until && s > e.until)) break
    if (addDays(s, len) >= from && !skips.has(s)) out.push(s)
  }
  return out
}

// 日期 → 那天的项目（只有有东西的天）。有时间又跨日的事切成每天一段：第一天从几点开始，中间的天当全天，最后一天到几点（到 24:00 的也当全天）
export function itemsByDay(events: CalEvent[], from: string, to: string): Map<string, CalItem[]> {
  const out = new Map<string, CalItem[]>()
  for (const e of events) {
    const days = daysBetween(e.start, lastDay(e)) + 1
    const timed = e.time !== null
    const endTime = endsAtMidnight(e) ? null : e.endTime
    for (const occ of occurrences(e, from, to)) {
      for (let n = Math.max(0, daysBetween(occ, from)); n < days; n++) {
        const date = addDays(occ, n)
        if (date > to) break
        const first = n === 0
        const last = n === days - 1
        const item: CalItem = {
          key: `event:${e.id}:${occ}`, source: 'event', id: e.id, occurrence: occ, date, title: e.title, emoji: e.emoji,
          from: timed && first ? e.time : null, to: timed && last ? endTime : null, allDay: !timed || (!first && !(last && endTime)),
          dayN: n + 1, days, repeat: e.repeat,
        }
        const list = out.get(date)
        if (list) list.push(item)
        else out.set(date, [item])
      }
    }
  }
  // 全天的在前，再按开始时间（从前一天接过来的当 00:00），再按标题
  for (const list of out.values()) list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.from ?? '00:00').localeCompare(b.from ?? '00:00') || a.title.localeCompare(b.title))
  return out
}

// 不能保存的原因；可以保存是 null
export function eventProblem(e: Pick<CalEvent, 'start' | 'end' | 'time' | 'endTime' | 'repeat' | 'until'>): string | null {
  if (e.end < e.start) return '结束日期不能早于开始日期'
  if ((e.time === null) !== (e.endTime === null)) return '开始和结束都要选时间'
  if (e.time !== null && e.endTime !== null && e.start === e.end && e.endTime <= e.time) return '结束时间要比开始晚'
  if (e.repeat !== 'none') {
    const max = MAX_DAYS[e.repeat]
    if (daysBetween(e.start, lastDay(e)) + 1 > max) return max === 1 ? '每天重复的事要在同一天里结束' : `${EVERY[e.repeat]}重复的事，一次最多 ${max} 天`
    if (e.until && e.until < e.start) return '「重复到」不能早于开始日期'
  }
  return null
}

// 改事件要写的栏位：只写改过的。改了开始日期或重复方式时一定清空 skips：
// 以前「只删这一次」的日期对不上新的时间表；这台设备看到的是空的也要写，另一台可能刚加了
export function eventWrites(prev: CalEvent, next: CalEvent): FieldWrite[] {
  const ch: Partial<CalEvent> = changes(prev, next)
  delete ch.id
  if (next.start !== prev.start || next.repeat !== prev.repeat) ch.skips = []
  return Object.entries(ch).map(([k, value]) => ({ path: [k], value }))
}

// 改开始日期：结束日期跟着移，长度不变
export const moveStart = (e: CalEvent, start: string): CalEvent => ({ ...e, start, end: addDays(start, daysBetween(e.start, e.end)) })

// 改开始时间：长度不变，结束时间（和日期）跟着移
export function moveTime(e: CalEvent, time: string): CalEvent {
  if (e.time === null || e.endTime === null) return { ...e, time }
  const len = Math.max(daysBetween(e.start, e.end) * 1440 + minutesOf(e.endTime) - minutesOf(e.time), 0)
  const endAt = minutesOf(time) + len
  return { ...e, time, end: addDays(e.start, Math.floor(endAt / 1440)), endTime: clock(endAt % 1440) }
}

// 「11月26日」和「11月26日 周四」
export const monthDay = (d: string) => `${month(d)}月${Number(d.slice(8))}日`
export const dayText = (d: string) => `${monthDay(d)} ${weekday(d)}`

// 新事件的预设：选的是今天就从下一个整点开始，不然 09:00；从日视图点钟点进来的用那个钟点；一小时，过了午夜日期往后一天
export function blankEvent(date: string, today: string, now: string, hour?: number): CalEvent {
  let start = date
  let h = hour ?? (date === today ? Math.floor(minutesOf(now) / 60) + 1 : 9)
  if (h >= 24) {
    start = addDays(start, 1)
    h -= 24
  }
  return {
    id: '', title: '', emoji: '📅', note: '', start, end: h === 23 ? addDays(start, 1) : start, time: clock(h * 60), endTime: clock(((h + 1) % 24) * 60),
    repeat: 'none', until: null, skips: [], createdAt: 0, updatedAt: 0,
  }
}

// 日视图里的一块：离 00:00 几分钟、多长；重叠的并排，col 是第几栏，cols 是这群一共几栏
export type Placed = { item: CalItem; top: number; height: number; col: number; cols: number }

export function layoutDay(items: CalItem[]): Placed[] {
  const spans = items
    .filter((i) => !i.allDay)
    .map((item) => {
      // 最矮 30 分钟（放得下一行字），太晚开始的往上挪，不会超出 24:00
      const top = Math.min(item.from ? minutesOf(item.from) : 0, 1410)
      return { item, top, end: Math.max(item.to ? minutesOf(item.to) : 1440, top + 30) }
    })
    .sort((a, b) => a.top - b.top || b.end - a.end)
  const out: Placed[] = []
  let group: Placed[] = []
  let colEnds: number[] = [] // 每一栏最后一块结束在哪
  let groupEnd = -1
  const close = () => group.forEach((p) => (p.cols = colEnds.length))
  for (const s of spans) {
    // 和这群都不重叠：上一群结束，开新的一群
    if (s.top >= groupEnd) {
      close()
      group = []
      colEnds = []
    }
    let col = colEnds.findIndex((end) => end <= s.top)
    if (col < 0) col = colEnds.length
    colEnds[col] = s.end
    const p = { item: s.item, top: s.top, height: s.end - s.top, col, cols: 0 }
    group.push(p)
    out.push(p)
    groupEnd = Math.max(groupEnd, s.end)
  }
  close()
  return out
}

// 月视图的 42 格：从这个月 1 号那周的周一开始，永远 6 行
export function monthGrid(m: string): string[] {
  const first = mondayOf(m + '-01')
  return Array.from({ length: 42 }, (_, i) => addDays(first, i))
}

export function repeatText(e: Pick<CalEvent, 'start' | 'repeat'>): string {
  if (e.repeat === 'weekly') return '每' + weekday(e.start)
  if (e.repeat === 'monthly') return `每月 ${Number(e.start.slice(8))} 号`
  if (e.repeat === 'yearly') return `每年 ${monthDay(e.start)}`
  return e.repeat === 'daily' ? '每天' : ''
}

export const itemTime = (i: CalItem) => (i.allDay ? '全天' : i.from ?? `到 ${i.to}`)

// 首页格子：今天有事写件数和下一件还没结束的有时间的事（没有就写第一件）；今天没事写 30 天内的下一件
export function homeCalendarText(events: CalEvent[], today: string, now: string): string {
  const days = itemsByDay(events, today, addDays(today, 30))
  const list = days.get(today)
  if (list) {
    const next = list.find((i) => !i.allDay && (i.to ?? '24:00') > now) ?? list[0]
    return `今天 ${list.length} 件 · ${itemTime(next)} ${next.title}`
  }
  const first = [...days.keys()].sort()[0]
  return first ? `接下来：${days.get(first)![0].title} · ${dateLabel(first, today)}` : '没有安排'
}
