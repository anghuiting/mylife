import { deleteField, doc, FieldPath, increment, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { groupLogs, newStart, ruleChange } from '../lib/habits'
import { live } from '../lib/sync'
import type { DayLog, Habit, Logs } from '../types'
import { binned, clean, col, reportRaw, reportTrash, shared, softDelete, track, useShared } from './core'

const habitsCol = () => col('habits')
const habitLogsCol = () => col('habitLogs')

const habitsSrc = shared<Habit[]>((set, err) =>
  onSnapshot(habitsCol(), (s) => {
    reportRaw('habits', s.docs)
    const all = s.docs.map((d) => ({ ...(d.data() as Habit), id: d.id }))
    reportTrash('habit', binned(all))
    set(live(all))
  }, err),
)
export const useHabits = () => useShared(habitsSrc)

// 每个习惯每年一份记录，读进来合并成「习惯 id → 每天的记录」
const logsSrc = shared<Record<string, Logs>>((set, err) =>
  onSnapshot(habitLogsCol(), (s) => {
    reportRaw('habitLogs', s.docs)
    set(groupLogs(s.docs.map((d) => d.data() as { habitId: string; days?: Logs })))
  }, err),
)
export const useHabitLogs = () => useShared(logsSrc)

export type HabitInput = Pick<Habit, 'name' | 'emoji' | 'category' | 'kind' | 'target' | 'unit' | 'schedule' | 'goalId'>

export function addHabit(p: HabitInput, today: string) {
  const ref = doc(habitsCol())
  track(() => setDoc(ref, { ...p, start: today, pauses: [], createdAt: Date.now() }))
  return ref.id
}

// 只传改过的栏位（见 lib/sync 的 changes）；没改什么就不写
export function updateHabit(id: string, p: Partial<Habit>) {
  if (Object.keys(p).length) track(() => updateDoc(doc(habitsCol(), id), clean(p)))
}

// 在编辑面板改习惯：改了安排或每天目标，原来的记在 past（用到昨天），以前的日子照旧按原来的算
export function editHabit(h: Habit, p: Partial<Habit>, today: string) {
  if (!Object.keys(p).length) return
  const rule = ruleChange(h, { ...h, ...p }, today)
  const data = clean(p)
  if (rule) data[`past.${rule.path[1]}`] = rule.value
  track(() => updateDoc(doc(habitsCol(), h.id), data))
}

// 删习惯：留记号（回收站），打卡记录先留着
export const deleteHabit = (id: string) => softDelete(doc(habitsCol(), id))

const logRef = (h: Habit, date: string) => doc(habitLogsCol(), `${h.id}_${date.slice(0, 4)}`)

// 写某一天：整条替换，不是合并，否则改掉的「跳过」「备注」会留下来；log 为 null 就删掉这天。
// 补记早于开始日期的天，开始日期提前到那天
export function setDayLog(h: Habit, date: string, log: DayLog | null) {
  const year = Number(date.slice(0, 4))
  track(() => setDoc(logRef(h, date), { habitId: h.id, year, days: { [date]: log ?? deleteField() } }, { mergeFields: ['habitId', 'year', new FieldPath('days', date)] }))
  const start = newStart(h, date, log)
  if (start) updateHabit(h.id, { start })
}

// +1：用 increment 累加，连点、两台设备同时点都会算进去；同时拿掉「跳过」，备注不动
export function addToDayLog(h: Habit, date: string, by: number) {
  const year = Number(date.slice(0, 4))
  const day = (k: string) => new FieldPath('days', date, k)
  track(() => setDoc(logRef(h, date), { habitId: h.id, year, days: { [date]: { v: increment(by), skip: deleteField() } } }, { mergeFields: ['habitId', 'year', day('v'), day('skip')] }))
  const start = newStart(h, date, { v: by })
  if (start) updateHabit(h.id, { start })
}

export const pauseHabit = (h: Habit, from: string) => updateHabit(h.id, { pauses: [...h.pauses, { from, to: null }] })

export const resumeHabit = (h: Habit, today: string) =>
  updateHabit(h.id, { pauses: h.pauses.map((p) => (p.to === null ? { ...p, to: today } : p)) })
