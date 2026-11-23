import { collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocs, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { auth, db } from './firebase'
import { todayISO } from './lib/dates'
import { groupLogs, newStart } from './lib/habits'
import { nextAfter } from './lib/tasks'
import type { Category, DayLog, Habit, Logs, Task } from './types'

// 数据结构：users/{uid}/tasks/{taskId}，users/{uid}/habits/{habitId}，users/{uid}/habitLogs/{habitId}_{YYYY}，users/{uid}/meta/settings
const uid = () => auth.currentUser!.uid
const tasksCol = () => collection(db, 'users', uid(), 'tasks')
const settingsDoc = () => doc(db, 'users', uid(), 'meta', 'settings')
const habitsCol = () => collection(db, 'users', uid(), 'habits')
const habitLogsCol = () => collection(db, 'users', uid(), 'habitLogs')

// 写入不等服务器确认：没网时先存在本机、界面立刻更新，联网后自动同步
const fail = (e: Error) => alert('保存失败：' + e.message)

export function useTasks() {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  useEffect(
    () => onSnapshot(tasksCol(), (s) => setTasks(s.docs.map((d) => ({ ...(d.data() as Task), id: d.id }))), fail),
    [],
  )
  return tasks
}

const PALETTE = ['#a99bd0', '#d9a5b3', '#d8b878', '#9db89a', '#93aecb', '#e0b49a', '#8fb8b5', '#c7a3c9']

export const DEFAULT_CATEGORIES: Category[] = ['个人', '家庭', '购物', '健康', '学习'].map((name, i) => ({
  name,
  color: PALETTE[i],
}))

export function useCategories() {
  const [cats, setCats] = useState(DEFAULT_CATEGORIES)
  useEffect(() => onSnapshot(settingsDoc(), (s) => setCats(s.data()?.categories ?? DEFAULT_CATEGORIES), fail), [])
  return cats
}

// 任务和习惯的分类分开存：settings.categories / settings.habitCategories
export function addCategory(cats: Category[], name: string, field: 'categories' | 'habitCategories' = 'categories') {
  const next = [...cats, { name, color: PALETTE[cats.length % PALETTE.length] }]
  setDoc(settingsDoc(), { [field]: next }, { merge: true }).catch(fail)
}

export function addTask(p: Partial<Task> & { title: string }) {
  const ref = doc(tasksCol())
  const { id: _, ...data } = {
    notes: '', date: null, someday: false, repeat: 'none', category: null, important: false,
    status: 'open', closedAt: null, nextId: null, createdAt: Date.now(), ...p,
  } as Task
  setDoc(ref, data).catch(fail)
  return ref.id
}

export const updateTask = (id: string, p: Partial<Task>) => updateDoc(doc(tasksCol(), id), p).catch(fail)
export const deleteTask = (id: string) => deleteDoc(doc(tasksCol(), id)).catch(fail)

// 完成任务；重复任务同时生成下一次，并记下它，方便撤销
export function completeTask(t: Task) {
  let nextId: string | null = null
  if (t.repeat !== 'none' && t.date) {
    const { id: _, ...rest } = t
    nextId = addTask({ ...rest, date: nextAfter(t.date, t.repeat, todayISO()), status: 'open', closedAt: null, nextId: null, createdAt: Date.now() })
  }
  updateTask(t.id, { status: 'done', closedAt: Date.now(), nextId })
}

// 撤销完成；如果当时生成了下一次，一并删掉
export function reopenTask(t: Task) {
  if (t.nextId) deleteTask(t.nextId)
  updateTask(t.id, { status: 'open', closedAt: null, nextId: null })
}

export async function exportData() {
  const [tasks, settings, habits, habitLogs] = await Promise.all([getDocs(tasksCol()), getDoc(settingsDoc()), getDocs(habitsCol()), getDocs(habitLogsCol())])
  const data = {
    exportedAt: new Date().toISOString(),
    tasks: tasks.docs.map((d) => ({ id: d.id, ...d.data() })),
    habits: habits.docs.map((d) => ({ id: d.id, ...d.data() })),
    habitLogs: habitLogs.docs.map((d) => ({ id: d.id, ...d.data() })),
    settings: settings.data() ?? null,
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = `mylife-${todayISO()}.json`
  a.click()
}

export function useHabits() {
  const [habits, setHabits] = useState<Habit[] | null>(null)
  useEffect(() => onSnapshot(habitsCol(), (s) => setHabits(s.docs.map((d) => ({ ...(d.data() as Habit), id: d.id }))), fail), [])
  return habits
}

// 每个习惯每年一份记录，读进来合并成「习惯 id → 每天的记录」
export function useHabitLogs() {
  const [logs, setLogs] = useState<Record<string, Logs> | null>(null)
  useEffect(
    () => onSnapshot(habitLogsCol(), (s) => setLogs(groupLogs(s.docs.map((d) => d.data() as { habitId: string; days?: Logs }))), fail),
    [],
  )
  return logs
}

export const DEFAULT_HABIT_CATEGORIES: Category[] = [
  { name: '健康', color: '#9db89a' },
  { name: '心态', color: '#a99bd0' },
  { name: '生活', color: '#e0b49a' },
  { name: '学习', color: '#93aecb' },
]

export function useHabitCategories() {
  const [cats, setCats] = useState(DEFAULT_HABIT_CATEGORIES)
  useEffect(() => onSnapshot(settingsDoc(), (s) => setCats(s.data()?.habitCategories ?? DEFAULT_HABIT_CATEGORIES), fail), [])
  return cats
}

export type HabitInput = Pick<Habit, 'name' | 'emoji' | 'category' | 'kind' | 'target' | 'unit' | 'schedule'>

export function addHabit(p: HabitInput, today: string) {
  const ref = doc(habitsCol())
  setDoc(ref, { ...p, start: today, pauses: [], createdAt: Date.now() }).catch(fail)
  return ref.id
}

export const updateHabit = (id: string, p: Partial<Habit>) => updateDoc(doc(habitsCol(), id), p).catch(fail)

// 删习惯时一并删掉它每一年的记录
export async function deleteHabit(id: string) {
  try {
    const logs = await getDocs(query(habitLogsCol(), where('habitId', '==', id)))
    for (const d of logs.docs) deleteDoc(d.ref).catch(fail)
    deleteDoc(doc(habitsCol(), id)).catch(fail)
  } catch (e) {
    fail(e as Error)
  }
}

// 写某一天：整条替换，不是合并，否则改掉的「跳过」「备注」会留下来；log 为 null 就删掉这天。
// 补记早于开始日期的天，开始日期提前到那天
export function setDayLog(h: Habit, date: string, log: DayLog | null) {
  const year = Number(date.slice(0, 4))
  const day = new FieldPath('days', date)
  setDoc(doc(habitLogsCol(), `${h.id}_${year}`), { habitId: h.id, year, days: { [date]: log ?? deleteField() } }, { mergeFields: ['habitId', 'year', day] }).catch(fail)
  const start = newStart(h, date, log)
  if (start) updateHabit(h.id, { start })
}

export const pauseHabit = (h: Habit, from: string) => updateHabit(h.id, { pauses: [...h.pauses, { from, to: null }] })

export const resumeHabit = (h: Habit, today: string) =>
  updateHabit(h.id, { pauses: h.pauses.map((p) => (p.to === null ? { ...p, to: today } : p)) })
