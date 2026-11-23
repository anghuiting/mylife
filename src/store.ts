import { collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocs, onSnapshot, query, setDoc, updateDoc, where, type CollectionReference } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { auth, db } from './firebase'
import { todayISO } from './lib/dates'
import { groupLogs, newStart } from './lib/habits'
import { nextAfter } from './lib/tasks'
import type { Bill, Category, DayLog, FinanceSettings, Goal, Habit, Logs, Task, Tx } from './types'

// 数据结构见 README：tasks、habits、habitLogs、finance（每月一份）、bills、savings、meta/settings、meta/finance
const uid = () => auth.currentUser!.uid
const tasksCol = () => collection(db, 'users', uid(), 'tasks')
const settingsDoc = () => doc(db, 'users', uid(), 'meta', 'settings')
const habitsCol = () => collection(db, 'users', uid(), 'habits')
const habitLogsCol = () => collection(db, 'users', uid(), 'habitLogs')
const financeCol = () => collection(db, 'users', uid(), 'finance')
const financeDoc = () => doc(db, 'users', uid(), 'meta', 'finance')
const billsCol = () => collection(db, 'users', uid(), 'bills')
const savingsCol = () => collection(db, 'users', uid(), 'savings')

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
  const [tasks, settings, habits, habitLogs, finance, financeSettings, bills, savings] = await Promise.all([
    getDocs(tasksCol()), getDoc(settingsDoc()), getDocs(habitsCol()), getDocs(habitLogsCol()),
    getDocs(financeCol()), getDoc(financeDoc()), getDocs(billsCol()), getDocs(savingsCol()),
  ])
  const all = (s: typeof tasks) => s.docs.map((d) => ({ id: d.id, ...d.data() }))
  const data = {
    exportedAt: new Date().toISOString(),
    tasks: all(tasks),
    habits: all(habits),
    habitLogs: all(habitLogs),
    finance: all(finance),
    bills: all(bills),
    savings: all(savings),
    settings: settings.data() ?? null,
    financeSettings: financeSettings.data() ?? null,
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

// ---------- 记账 ----------

export const newId = () => doc(billsCol()).id

const DAILY = (id: string, name: string, emoji: string) => ({ id, name, emoji, kind: 'daily' as const, opening: 0, archived: false })
// '🍜餐饮 🛒买菜' → [{ emoji: '🍜', name: '餐饮' }, …]：每项第一个字是 emoji
const cats = (list: string) =>
  list.split(' ').map((x) => {
    const [emoji, ...rest] = [...new Intl.Segmenter().segment(x)].map((g) => g.segment)
    return { emoji, name: rest.join('') }
  })

export const DEFAULT_FINANCE: FinanceSettings = {
  accounts: [DAILY('cash', '现金', '💵'), DAILY('bank', '银行卡', '💳'), DAILY('tng', "Touch 'n Go", '📱')],
  expenseCats: cats('🍜餐饮 🛒买菜 🚗交通 🛍️购物 🏠居住 💡水电网 🎬娱乐 💊医疗 📚学习 📦其他'),
  incomeCats: cats('💼工资 🎁奖金 💻副业 🏦利息 📦其他'),
  budget: { total: null, byCategory: {} },
  lastRates: {},
}

export function useFinanceSettings() {
  const [s, setS] = useState(DEFAULT_FINANCE)
  useEffect(() => onSnapshot(financeDoc(), (d) => setS({ ...DEFAULT_FINANCE, ...(d.data() as Partial<FinanceSettings> | undefined) }), fail), [])
  return s
}

// 只替换传进来的那几项（整项替换，不是合并，删掉的分类预算才不会留下来）
export const saveFinanceSettings = (p: Partial<FinanceSettings>) => setDoc(financeDoc(), p, { mergeFields: Object.keys(p) }).catch(fail)

// 每个月的账存成一份：users/{uid}/finance/{YYYY-MM}，txs 里一笔一项
export function useTxs() {
  const [txs, setTxs] = useState<Tx[] | null>(null)
  useEffect(
    () =>
      onSnapshot(
        financeCol(),
        (s) => setTxs(s.docs.flatMap((d) => Object.entries((d.data().txs ?? {}) as Record<string, Omit<Tx, 'id'>>).map(([id, t]) => ({ ...t, id })))),
        fail,
      ),
    [],
  )
  return txs
}

// 新的一笔 id 为空；改一笔是整条替换。改了日期跨月时，从原来那个月删掉
export function saveTx(tx: Tx, prev?: Tx) {
  const id = tx.id || newId()
  const { id: _, ...data } = tx
  const month = tx.date.slice(0, 7)
  setDoc(doc(financeCol(), month), { month, txs: { [id]: data } }, { mergeFields: ['month', new FieldPath('txs', id)] }).catch(fail)
  if (prev && prev.date.slice(0, 7) !== month) deleteTx(prev)
  return id
}

export const deleteTx = (tx: Tx) => updateDoc(doc(financeCol(), tx.date.slice(0, 7)), new FieldPath('txs', tx.id), deleteField()).catch(fail)

function useDocs<T extends { createdAt: number }>(col: () => CollectionReference) {
  const [items, setItems] = useState<T[] | null>(null)
  useEffect(
    () => onSnapshot(col(), (s) => setItems(s.docs.map((d) => ({ ...d.data(), id: d.id }) as unknown as T).sort((a, b) => a.createdAt - b.createdAt)), fail),
    [col],
  )
  return items
}

function saveDoc<T extends { id: string }>(col: () => CollectionReference, item: T) {
  const { id, ...data } = item
  setDoc(doc(col(), id || newId()), data).catch(fail)
}

export const useBills = () => useDocs<Bill>(billsCol)
export const saveBill = (b: Bill) => saveDoc(billsCol, b)
export const deleteBill = (id: string) => deleteDoc(doc(billsCol(), id)).catch(fail)

export const useGoals = () => useDocs<Goal>(savingsCol)
export const saveGoal = (g: Goal) => saveDoc(savingsCol, g)
export const deleteGoal = (id: string) => deleteDoc(doc(savingsCol(), id)).catch(fail)
