import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { auth, db } from './firebase'
import { todayISO } from './lib/dates'
import { nextAfter } from './lib/tasks'
import type { Category, Task } from './types'

// 数据结构：users/{uid}/tasks/{taskId}，users/{uid}/meta/settings
const uid = () => auth.currentUser!.uid
const tasksCol = () => collection(db, 'users', uid(), 'tasks')
const settingsDoc = () => doc(db, 'users', uid(), 'meta', 'settings')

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

export function addCategory(cats: Category[], name: string) {
  const categories = [...cats, { name, color: PALETTE[cats.length % PALETTE.length] }]
  setDoc(settingsDoc(), { categories }, { merge: true }).catch(fail)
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
  const [tasks, settings] = await Promise.all([getDocs(tasksCol()), getDoc(settingsDoc())])
  const data = {
    exportedAt: new Date().toISOString(),
    tasks: tasks.docs.map((d) => ({ id: d.id, ...d.data() })),
    settings: settings.data() ?? null,
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = `mylife-${todayISO()}.json`
  a.click()
}
