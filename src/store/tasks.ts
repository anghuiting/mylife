import { arrayUnion, deleteDoc, doc, onSnapshot, runTransaction, setDoc, updateDoc, writeBatch, type Unsubscribe } from 'firebase/firestore'
import { db } from '../firebase'
import { archiveIndex, archivePlan, mergeTasks, toArchive, unarchivePlan, type ArchiveDoc, type StoredTask } from '../lib/archive'
import { todayISO } from '../lib/dates'
import { nextAfter } from '../lib/tasks'
import type { Category, Task } from '../types'
import { binned, clean, col, meta, reportRaw, reportTrash, setDocWrites, shared, softDelete, track, useShared } from './core'

const tasksCol = () => col('tasks')
const archiveCol = () => col('taskArchive')
const settingsDoc = () => meta('settings')

// 任务清单 + 归档（taskArchive，每月一份）合成一份清单；规则见 lib/archive。
// stored / months 留着给归档和「改归档的任务」用
let stored: StoredTask[] = []
let months = new Map<string, string[]>()
const tasksSrc = shared<Task[]>((set, err) => {
  let docs: StoredTask[] | null = null
  let archive: ArchiveDoc[] | null = null
  const publish = () => {
    if (!docs || !archive) return
    stored = docs
    months = archiveIndex(archive)
    set(mergeTasks(docs, archive))
  }
  const stops: Unsubscribe[] = []
  // 其中一个出错：两个都关掉，下次有使用者时一起重新开始
  const broken = (e: Error) => {
    stops.forEach((f) => f())
    err(e)
  }
  stops.push(
    onSnapshot(tasksCol(), (s) => {
      reportRaw('tasks', s.docs)
      docs = s.docs.map((d) => ({ ...(d.data() as Task), id: d.id }))
      reportTrash('task', binned(docs))
      publish()
    }, broken),
    onSnapshot(archiveCol(), (s) => {
      reportRaw('taskArchive', s.docs)
      archive = s.docs.map((d) => ({ month: d.id, data: d.data() }))
      publish()
    }, broken),
  )
  return () => stops.forEach((f) => f())
})
export const useTasks = () => useShared(tasksSrc)

export function addTask(p: Partial<Task> & { title: string }) {
  const ref = doc(tasksCol())
  const { id: _, archived: _a, ...data } = {
    notes: '', date: null, someday: false, repeat: 'none', category: null, important: false,
    status: 'open', closedAt: null, nextId: null, createdAt: Date.now(), ...p,
  } as Task
  track(() => setDoc(ref, data))
  return ref.id
}

// 归档的任务要改：先搬回任务清单（已经套上修改），归档里拿掉并留记号；一批写入，没网也能做
function moveBack(t: Task, patch: Partial<Task> & { deletedAt?: number }) {
  const { task, archive } = unarchivePlan(t, patch, months, Date.now())
  const batch = writeBatch(db)
  batch.set(doc(tasksCol(), t.id), task)
  setDocWrites(batch, archiveCol, archive)
  track(() => batch.commit())
}

// 是不是归档的，看现在读到的那份（面板开着时可能刚被归档或搬回来），不看呼叫的一方手上那份
const latest = (t: Task) => tasksSrc.get()?.find((x) => x.id === t.id) ?? t
export const archiveMonths = () => months

// 只传改过的栏位（见 lib/sync 的 changes）；没改什么就不写。归档的先搬回来
export function updateTask(t: Task, p: Partial<Task>) {
  const { archived: _, ...patch } = p
  if (!Object.keys(patch).length) return
  const cur = latest(t)
  if (cur.archived) moveBack(cur, patch)
  else track(() => updateDoc(doc(tasksCol(), t.id), clean(patch)))
}
// 删除：留记号（回收站）；归档的搬回来再写 deletedAt
export function deleteTask(t: Task) {
  const cur = latest(t)
  if (cur.archived) moveBack(cur, { deletedAt: Date.now() })
  else softDelete(doc(tasksCol(), t.id))
}

// 完成任务；重复任务同时生成下一次，并记下它，方便撤销
export function completeTask(t: Task) {
  let nextId: string | null = null
  if (t.repeat !== 'none' && t.date) {
    const { id: _, archived: _a, ...rest } = t
    nextId = addTask({ ...rest, date: nextAfter(t.date, t.repeat, todayISO()), status: 'open', closedAt: null, nextId: null, createdAt: Date.now() })
  }
  updateTask(t, { status: 'done', closedAt: Date.now(), nextId })
}

// 撤销完成；如果当时生成了下一次、而且还没做，真的删掉（程序自己建的，不进回收站）。
// next 是读到的那一次：已经做完或取消了就留着（例如在日历上点了以前某一次的圆圈）
export function reopenTask(t: Task, next?: Task) {
  const drop = !!t.nextId && (!next || next.status === 'open')
  if (drop) track(() => deleteDoc(doc(tasksCol(), t.nextId!)))
  updateTask(t, { status: 'open', closedAt: null, nextId: drop ? null : t.nextId })
}

// 把完成或取消满 30 天的任务搬进归档：交易里从服务器读最新的，确认还是该归档的才搬（要么一批全搬好，要么都不动）；
// 没网时交易会失败，下次再试。返回搬了几个
export async function archiveOld(now = Date.now()) {
  const list = toArchive(stored, now)
  let moved = 0
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100)
    moved += await runTransaction(db, async (tx) => {
      const snaps = await Promise.all(part.map((t) => tx.get(doc(tasksCol(), t.id))))
      const fresh = toArchive(snaps.filter((d) => d.exists()).map((d) => ({ ...(d.data() as Task), id: d.id })), now)
      setDocWrites(tx, archiveCol, fresh.flatMap((t) => archivePlan(t, months, now)))
      for (const t of fresh) tx.delete(doc(tasksCol(), t.id))
      return fresh.length
    })
  }
  return moved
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

const settingsSrc = shared<Record<string, unknown>>((set, err) =>
  onSnapshot(settingsDoc(), (s) => {
    reportRaw('meta/settings', [s])
    set(s.data() ?? {})
  }, err),
)

// 设定（分类、主题颜色、首页顺序……）：meta/settings 整份
export const useSettings = () => useShared(settingsSrc)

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
