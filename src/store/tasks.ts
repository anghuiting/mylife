import { arrayUnion, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { todayISO } from '../lib/dates'
import { live } from '../lib/sync'
import { nextAfter } from '../lib/tasks'
import type { Category, Task } from '../types'
import { clean, col, meta, shared, softDelete, track, useShared } from './core'

const tasksCol = () => col('tasks')
const settingsDoc = () => meta('settings')

const tasksSrc = shared<Task[]>((set, err) => onSnapshot(tasksCol(), (s) => set(live(s.docs.map((d) => ({ ...(d.data() as Task), id: d.id })))), err))
export const useTasks = () => useShared(tasksSrc)

export function addTask(p: Partial<Task> & { title: string }) {
  const ref = doc(tasksCol())
  const { id: _, ...data } = {
    notes: '', date: null, someday: false, repeat: 'none', category: null, important: false,
    status: 'open', closedAt: null, nextId: null, createdAt: Date.now(), ...p,
  } as Task
  track(() => setDoc(ref, data))
  return ref.id
}

// 只传改过的栏位（见 lib/sync 的 changes）；没改什么就不写
export function updateTask(id: string, p: Partial<Task>) {
  if (Object.keys(p).length) track(() => updateDoc(doc(tasksCol(), id), clean(p)))
}
export const deleteTask = (id: string) => softDelete(doc(tasksCol(), id))

// 完成任务；重复任务同时生成下一次，并记下它，方便撤销
export function completeTask(t: Task) {
  let nextId: string | null = null
  if (t.repeat !== 'none' && t.date) {
    const { id: _, ...rest } = t
    nextId = addTask({ ...rest, date: nextAfter(t.date, t.repeat, todayISO()), status: 'open', closedAt: null, nextId: null, createdAt: Date.now() })
  }
  updateTask(t.id, { status: 'done', closedAt: Date.now(), nextId })
}

// 撤销完成；如果当时生成了下一次、而且还没做，真的删掉（程序自己建的，不进回收站）。
// next 是读到的那一次：已经做完或取消了就留着（例如在日历上点了以前某一次的圆圈）
export function reopenTask(t: Task, next?: Task) {
  const drop = !!t.nextId && (!next || next.status === 'open')
  if (drop) track(() => deleteDoc(doc(tasksCol(), t.nextId!)))
  updateTask(t.id, { status: 'open', closedAt: null, nextId: drop ? null : t.nextId })
}

// ---------- 分类（任务和习惯分开存：settings.categories / settings.habitCategories） ----------

const PALETTE = ['#a99bd0', '#d9a5b3', '#d8b878', '#9db89a', '#93aecb', '#e0b49a', '#8fb8b5', '#c7a3c9']

export const DEFAULT_CATEGORIES: Category[] = ['个人', '家庭', '购物', '健康', '学习'].map((name, i) => ({
  name,
  color: PALETTE[i],
}))

export const DEFAULT_HABIT_CATEGORIES: Category[] = [
  { name: '健康', color: '#9db89a' },
  { name: '心态', color: '#a99bd0' },
  { name: '生活', color: '#e0b49a' },
  { name: '学习', color: '#93aecb' },
]

const settingsSrc = shared<Record<string, unknown>>((set, err) => onSnapshot(settingsDoc(), (s) => set(s.data() ?? {}), err))

// 还没有清单时给默认分类（同一个常数，addCategory 认得出来）
export const useCategories = () => (useShared(settingsSrc)?.categories as Category[] | undefined) ?? DEFAULT_CATEGORIES
export const useHabitCategories = () => (useShared(settingsSrc)?.habitCategories as Category[] | undefined) ?? DEFAULT_HABIT_CATEGORIES

// 用 arrayUnion 和服务器上的清单合并：新设备离线时新增，不会盖掉原来的清单。
// 还没有清单（显示的是默认分类）就连默认的一起加。没有删除分类的功能，所以合并不会把删掉的加回来
export function addCategory(cats: Category[], name: string, field: 'categories' | 'habitCategories' = 'categories') {
  const add = { name, color: PALETTE[cats.length % PALETTE.length] }
  const defaults = field === 'categories' ? DEFAULT_CATEGORIES : DEFAULT_HABIT_CATEGORIES
  track(() => setDoc(settingsDoc(), { [field]: arrayUnion(...(cats === defaults ? [...defaults, add] : [add])) }, { merge: true }))
}
