import type { Entry, Habit, Mood, Sop, SopRun, WellDay, WellnessSettings } from '../types'
import { addDays, dow, mondayOf, toISO } from './dates'

// 规则见 docs/2026-11-23-wellness-design.md；等级都是 1 = 最好 … 5 = 最差

export const ENERGY = ['满格', '充足', '一般', '偏低', '没电']
export const STRESS = ['很轻松', '轻松', '一般', '有压力', '压力很大']
export const SLEEP_QUALITY = ['很好', '不错', '一般', '不好', '很差']

export const blankDay = (): WellDay => ({
  mood: null, energy: null, stress: null, sleep: { bed: null, wake: null, quality: null }, exercise: [], symptoms: [], weight: null, note: '',
})

const minutesOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

// 睡了多久（分钟）；跨午夜就加 24 小时；缺一个就不算
export function sleepMinutes(s: WellDay['sleep']) {
  if (!s.bed || !s.wake) return null
  return (minutesOf(s.wake) - minutesOf(s.bed) + 1440) % 1440
}

// SOP 的周期：每天、固定几天 → 那天；每周 → 'W' + 那周周一；每月 → 'M' + 月份；需要时 → null（每次开始是新的一次）
export function periodKey(sop: Sop, date: string) {
  const f = sop.freq.type
  if (f === 'daily' || f === 'days') return date
  if (f === 'weekly') return 'W' + mondayOf(date)
  if (f === 'monthly') return 'M' + date.slice(0, 7)
  return null
}

// 今天要不要出现（每周、每月的在完成前每天都出现）
const showsOn = (sop: Sop, date: string) => sop.freq.type !== 'ondemand' && (sop.freq.type !== 'days' || sop.freq.days.includes(dow(date)))

const EMPTY: SopRun = { done: [], complete: false, at: 0 }

export function runOf(sop: Sop, runs: Record<string, SopRun> | undefined, date: string) {
  const k = periodKey(sop, date)
  return (k && runs?.[k]) || EMPTY
}

const byTime = (a: Sop, b: Sop) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.createdAt - b.createdAt

// 今天的清单：没完成的按时间排（没设时间的在后面）；这一轮完成的放一边；「需要时」的单独放
export function todaySops(sops: Sop[], runs: Record<string, Record<string, SopRun>>, date: string) {
  const shown = sops.filter((s) => showsOn(s, date)).sort(byTime)
  return {
    due: shown.filter((s) => !runOf(s, runs[s.id], date).complete),
    done: shown.filter((s) => runOf(s, runs[s.id], date).complete),
    ondemand: sops.filter((s) => s.freq.type === 'ondemand').sort(byTime),
  }
}

// 打勾 / 取消；按当时的步骤算是不是全部完成
export function toggleStep(sop: Sop, run: SopRun, stepId: string): SopRun {
  const done = run.done.includes(stepId) ? run.done.filter((x) => x !== stepId) : [...run.done, stepId]
  return { ...run, done, complete: sop.steps.length > 0 && sop.steps.every((s) => done.includes(s.id)) }
}

// 「需要时」清单这一天还没完成的那次（同一天开始了几次取最后一次）
export function activeRun(runs: Record<string, SopRun> | undefined, date: string): [string, SopRun] | null {
  const open = Object.entries(runs ?? {}).filter(([k, r]) => k.startsWith(date + '#') && !r.complete).sort((a, b) => b[1].at - a[1].at)
  return open[0] ?? null
}

// 「需要时」清单最近的一次：[周期, 记录]
export function latestRun(runs: Record<string, SopRun> | undefined): [string, SopRun] | null {
  const all = Object.entries(runs ?? {}).sort((a, b) => b[0].slice(0, 10).localeCompare(a[0].slice(0, 10)) || b[1].at - a[1].at)
  return all[0] ?? null
}

// 完成统计：只算清单建立以后的日子。每天 / 固定几天算该出现的日子（今天还没过完，完成了才算进去）；
// 每周 / 每月算周、月（这一周 / 这个月完成了才算进去）；需要时算完成了几次
export function sopStats(sop: Sop, runs: Record<string, SopRun>, dates: string[], today: string) {
  const f = sop.freq.type
  const start = toISO(new Date(sop.createdAt))
  const past = dates.filter((d) => d <= today && d >= start)
  if (f === 'ondemand') {
    const n = Object.entries(runs).filter(([k, r]) => r.complete && past.includes(k.slice(0, 10))).length
    return { done: n, total: n, unit: '次' }
  }
  if (f === 'daily' || f === 'days') {
    const due = past.filter((d) => showsOn(sop, d) && (d !== today || runs[d]?.complete))
    return { done: due.filter((d) => runs[d]?.complete).length, total: due.length, unit: '天' }
  }
  const keys = [...new Set(past.map((d) => periodKey(sop, d)!))]
  const current = periodKey(sop, today)
  const counted = keys.filter((k) => k !== current || runs[k]?.complete)
  return { done: counted.filter((k) => runs[k]?.complete).length, total: counted.length, unit: f === 'weekly' ? '周' : '月' }
}

// 那天的心情：这里记的优先；没有就用那天最后写、有心情的日记（以前在日记里选的心情）
export function dayMood(date: string, days: Record<string, WellDay>, entries: Entry[]): Mood | null {
  const own = days[date]?.mood
  if (own) return own
  const e = entries.filter((x) => x.date === date && x.mood).sort((a, b) => b.createdAt - a.createdAt)[0]
  return e?.mood ?? null
}

// 每天的心情一次算好（日记按心情筛选时用），规则同 dayMood
export function moodsByDate(days: Record<string, WellDay>, entries: Entry[]) {
  const out: Record<string, Mood> = {}
  for (const e of [...entries].sort((a, b) => a.createdAt - b.createdAt)) if (e.mood) out[e.date] = e.mood
  for (const [d, day] of Object.entries(days)) if (day.mood) out[d] = day.mood
  return out
}

// 喝水用哪个习惯：先用设定的；没设就找名字带「水」的数量类习惯（暂停的不算）
export function waterHabit(habits: Habit[], id: string | null) {
  const picked = id ? habits.find((h) => h.id === id) : undefined
  if (picked) return picked
  return [...habits].sort((a, b) => a.createdAt - b.createdAt).find((h) => h.kind === 'count' && h.name.includes('水') && !h.pauses.some((p) => p.to === null)) ?? null
}

// 最近 n 天，从早到晚
export const lastDays = (today: string, n: number) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1))

// 分钟 → 「7 小时 30 分」；先四舍五入，不会出现 60 分
export function formatDuration(m: number) {
  const r = Math.round(m)
  return `${Math.floor(r / 60)} 小时 ${r % 60} 分`
}

// 体重：逗号当小数点，保留一位小数；空的 → null；看不懂 → 'invalid'（不改原来的）
export function parseWeight(s: string): number | null | 'invalid' {
  const t = s.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 'invalid'
}

export function average(nums: (number | null)[]) {
  const v = nums.filter((x): x is number => x !== null)
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null
}

// 身体不适各出现在哪几天；次数多的在前，一样多的按先出现的
export function symptomDays(days: Record<string, WellDay>, dates: string[]) {
  const m = new Map<string, string[]>()
  for (const d of dates) for (const t of days[d]?.symptoms ?? []) m.set(t, [...(m.get(t) ?? []), d])
  return [...m]
    .map(([tag, ds]) => ({ tag, dates: ds }))
    .sort((a, b) => b.dates.length - a.dates.length || a.dates[0].localeCompare(b.dates[0]))
}

// 体重：最新值和比范围里第一次记的变化
export function weightChange(days: Record<string, WellDay>, dates: string[]) {
  const v = dates.map((d) => days[d]?.weight ?? null).filter((x): x is number => x !== null)
  if (!v.length) return { latest: null, change: null }
  return { latest: v[v.length - 1], change: v.length > 1 ? Math.round((v[v.length - 1] - v[0]) * 10) / 10 : null }
}

const steps = (prefix: string, list: string[]) => list.map((text, i) => ({ id: `${prefix}${i + 1}`, text }))

export const DEFAULT_WELLNESS: WellnessSettings = {
  sops: [
    { id: 'morning', name: '早晨流程', emoji: '🌅', freq: { type: 'daily' }, time: '07:00', createdAt: 1, steps: steps('m', ['喝一杯温水', '拉伸 5 分钟', '洁面', '爽肤水 + 精华', '防晒']) },
    { id: 'night', name: '睡前流程', emoji: '🌙', freq: { type: 'daily' }, time: '22:30', createdAt: 2, steps: steps('n', ['卸妆洁面', '精华', '面霜', '放下手机']) },
    { id: 'weekend', name: '周末自我照顾', emoji: '🛁', freq: { type: 'weekly' }, time: null, createdAt: 3, steps: steps('w', ['敷面膜', '剪指甲', '换床单']) },
  ],
  exerciseKinds: [
    { emoji: '🚶', name: '走路' }, { emoji: '🏃', name: '跑步' }, { emoji: '🧘', name: '瑜伽' }, { emoji: '🏋️', name: '健身' }, { emoji: '🏊', name: '游泳' },
    { emoji: '🚴', name: '骑车' }, { emoji: '🏸', name: '球类' }, { emoji: '💃', name: '跳舞' }, { emoji: '🤸', name: '拉伸' }, { emoji: '📦', name: '其他' },
  ],
  symptoms: ['头痛', '感冒', '胃不舒服', '生理期', '过敏', '腰酸背痛', '失眠'],
  waterHabitId: null,
}

// 网页内容先显示刚写的（还没从 Firestore 读回来），读回来一样了就拿掉；比较时不管字段顺序
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  return Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => sameValue(x[k], y[k]))
}

export function reconcile<T>(pending: Record<string, T>, stored: Record<string, T>) {
  return Object.fromEntries(Object.entries(pending).filter(([k, v]) => !sameValue(stored[k], v)))
}

// 服务器确认设置还没建过：把默认值存一次，以后没网打开也能从本机读到
export const shouldWriteDefaults = (snap: { exists: boolean; fromCache: boolean }) => !snap.exists && !snap.fromCache

// 设置要等服务器确认才用默认值（新设备上没网时不会把原来的清单覆盖掉）
export function wellnessLoaded(snap: { exists: boolean; fromCache: boolean; data?: Partial<WellnessSettings> }): WellnessSettings | null {
  if (!snap.exists && snap.fromCache) return null
  return { ...DEFAULT_WELLNESS, ...snap.data }
}
