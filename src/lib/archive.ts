// 完成很久的任务归档：users/{uid}/taskArchive/{YYYY-MM}，按完成（或取消）的月份每月一份；
// 规则见 docs/2026-11-25-quick-add-search-trash-design.md 第 4 节
import type { Task } from '../types'
import { toISO } from './dates'
import { DELETE, type DocWrite } from './sync'

export const ARCHIVE_DAYS = 30
const DAY = 86_400_000

// 任务清单里读到的：可能在回收站（deletedAt），也可能是残缺的（没有 createdAt）
export type StoredTask = Task & { deletedAt?: number }
// 归档的一份：文档 id（月份）和资料 { month, tasks, deleted }
export type ArchiveDoc = { month: string; data: Record<string, unknown> }

type Doc = Record<string, unknown>
const obj = (v: unknown): Doc => (typeof v === 'object' && v !== null ? (v as Doc) : {})
const complete = (v: unknown) => typeof obj(v).createdAt === 'number'

// 完成或取消满 30 天、没删、资料完整、还没归档的
export const toArchive = (tasks: StoredTask[], now: number): Task[] =>
  tasks.filter((t) => t.status !== 'open' && t.closedAt != null && t.closedAt < now - ARCHIVE_DAYS * DAY && !t.deletedAt && complete(t) && !t.archived)

export const archiveMonth = (t: Task) => toISO(new Date(t.closedAt!)).slice(0, 7)

// 归档里还在的（没有删除记号、资料完整），从早的月份到晚的月份
function archived(archive: ArchiveDoc[]) {
  const out: [string, string, Doc][] = []
  for (const { month, data } of [...archive].sort((a, b) => a.month.localeCompare(b.month))) {
    const deleted = obj(data.deleted)
    for (const [id, v] of Object.entries(obj(data.tasks))) if (!deleted[id] && complete(v)) out.push([month, id, obj(v)])
  }
  return out
}

// 每个 id 在归档的哪几个月份（正常只有一个）
export function archiveIndex(archive: ArchiveDoc[]) {
  const idx = new Map<string, string[]>()
  for (const [month, id] of archived(archive)) idx.set(id, [...(idx.get(id) ?? []), month])
  return idx
}

// 任务清单 + 归档的（在记忆里标 archived，不存）。同一个 id 两边都有时用任务清单那份（在回收站里的也算，残缺的不算）；
// 归档里同一个 id 在几个月份时用后面那个月的
export function mergeTasks(docs: StoredTask[], archive: ArchiveDoc[]): Task[] {
  const taken = new Set(docs.filter(complete).map((t) => t.id))
  const old = new Map<string, Task>()
  for (const [, id, v] of archived(archive)) if (!taken.has(id)) old.set(id, { ...(v as Omit<Task, 'id'>), id, archived: true })
  return [...docs.filter((t) => complete(t) && !t.deletedAt), ...old.values()]
}

const stored = (t: Task) => {
  const { id: _, archived: _a, ...data } = t
  return data
}

// 搬进归档：写进完成的月份并清掉那里的记号；别的月份有同一个就拿掉并留记号（同一个任务在归档里只留一份）
export function archivePlan(t: Task, months: Map<string, string[]>, now: number): DocWrite[] {
  const month = archiveMonth(t)
  const out: DocWrite[] = [{ month, writes: [{ path: ['month'], value: month }, { path: ['tasks', t.id], value: stored(t) }, { path: ['deleted', t.id], value: DELETE }] }]
  for (const m of months.get(t.id) ?? []) if (m !== month) out.push({ month: m, writes: [{ path: ['tasks', t.id], value: DELETE }, { path: ['deleted', t.id], value: now }] })
  return out
}

// 从归档的每个月份拿掉并留记号（搬回任务清单、永久删除任务时用）
export const dropFromArchive = (id: string, months: Map<string, string[]>, now: number, fallback?: string): DocWrite[] =>
  (months.get(id) ?? (fallback ? [fallback] : [])).map((month) => ({ month, writes: [{ path: ['tasks', id], value: DELETE }, { path: ['deleted', id], value: now }] }))

// 改归档的任务：先搬回任务清单（整份，已经套上修改；undefined 的栏位不写），归档里拿掉并留记号
export function unarchivePlan(t: Task, patch: Partial<Task> & { deletedAt?: number }, months: Map<string, string[]>, now: number) {
  const task = Object.fromEntries(Object.entries({ ...stored(t), ...patch }).filter(([k, v]) => v !== undefined && k !== 'id' && k !== 'archived'))
  return { task, archive: dropFromArchive(t.id, months, now, archiveMonth(t)) }
}
