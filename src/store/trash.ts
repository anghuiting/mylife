import { deleteField, doc, FieldPath, runTransaction, writeBatch, type DocumentReference, type DocumentSnapshot, type WriteBatch } from 'firebase/firestore'
import { useMemo } from 'react'
import { db } from '../firebase'
import { dropFromArchive } from '../lib/archive'
import { folderBackLists } from '../lib/collections'
import { DELETE } from '../lib/sync'
import { folderPurge, photosFreed, stillPurgeable, trashRows, type TrashKind, type TrashRow } from '../lib/trash'
import type { BinnedFolder, CollectionsSettings } from '../types'
import { useCollections, useItems } from './collections'
import { col, meta, setDocWrites, track, useTrashRaw } from './core'
import { useFoodLog, useMyFoods } from './diet'
import { useEvents } from './events'
import { useBills, useSavingGoals, useTxs } from './finance'
import { useGoals } from './goals'
import { useHabits } from './habits'
import { deletePhotos, useEntries } from './journal'
import { useGroceryLists, useMeals } from './meals'
import { useRecipes } from './recipes'
import { archiveMonths, useTasks } from './tasks'

// 回收站：规则在 lib/trash，见 docs/2026-11-25-quick-add-search-trash-design.md 第 3 节

// 每条一份的放在哪个集合；每月一份的是 [集合, 栏位]
const DOC_COL: Partial<Record<TrashKind, string>> = { task: 'tasks', habit: 'habits', bill: 'bills', saving: 'savings', goal: 'goals', event: 'events', recipe: 'recipes', grocery: 'grocery', myFood: 'foods', item: 'items' }
const MONTH_COL: Partial<Record<TrashKind, [string, string]>> = { tx: ['finance', 'txs'], entry: ['journal', 'entries'], meal: ['meals', 'meals'], food: ['food', 'foods'] }
const KINDS: TrashKind[] = ['task', 'habit', 'tx', 'bill', 'saving', 'goal', 'event', 'entry', 'item', 'folder', 'recipe', 'meal', 'grocery', 'food', 'myFood']

// rows 包括 hidden 的（收藏夹已经不在的项）；inUse 是没删的、有照片的记录（永久删除时不删它们用到的照片）
export type TrashState = { rows: TrashRow[]; inUse: { photos?: { id: string }[] }[]; collections: CollectionsSettings }

// 回收站要用的监听都打开（首页本来就开着大部分），全部读到以后才有资料
export function useTrash(): TrashState | null {
  const lists = [useTasks(), useHabits(), useTxs(), useBills(), useSavingGoals(), useGoals(), useEvents(), useMeals(), useGroceryLists(), useFoodLog(), useMyFoods()]
  const entries = useEntries()
  const items = useItems()
  const recipes = useRecipes()
  const collections = useCollections()
  const raw = useTrashRaw()
  const ready = lists.every((l) => l !== null) && !!entries && !!items && !!recipes && !!collections && KINDS.every((k) => raw[k])
  return useMemo(
    () => (ready ? { rows: trashRows(raw, collections!.folders), inUse: [...entries!, ...items!, ...recipes!], collections: collections! } : null),
    [ready, raw, entries, items, recipes, collections],
  )
}

// 收藏夹从 deletedFolders 搬回 folders（folders 里已经有了就不再加）
function folderBack(batch: WriteBatch, c: CollectionsSettings, id: string) {
  const lists = folderBackLists(c, id)
  if (lists) batch.set(meta('collections'), lists, { mergeFields: ['folders', 'deletedFolders'] })
}

// 还原：拿掉删除记号，放回原来的地方。不用交易，没网也能还原
export function restoreFromTrash(row: TrashRow, s: TrashState) {
  const batch = writeBatch(db)
  const unbin = (c: string, id: string) => batch.update(doc(col(c), id), { deletedAt: deleteField() })
  const m = MONTH_COL[row.kind]
  if (m) setDocWrites(batch, () => col(m[0]), [{ month: row.month!, writes: [{ path: ['deleted', row.id], value: DELETE }] }])
  else if (row.kind === 'folder') {
    folderBack(batch, s.collections, row.id)
    for (const id of row.itemIds ?? []) unbin('items', id)
  } else {
    unbin(DOC_COL[row.kind]!, row.id)
    // 收藏项的收藏夹也在回收站：收藏夹一起回来（只带回这一项）
    if (row.kind === 'item' && row.folderId) folderBack(batch, s.collections, row.folderId)
  }
  track(() => batch.commit())
}

const refOf = (r: TrashRow): DocumentReference => {
  const m = MONTH_COL[r.kind]
  if (m) return doc(col(m[0]), r.month!)
  if (r.kind === 'folder') return meta('collections')
  return doc(col(DOC_COL[r.kind]!), r.id)
}

// 习惯的打卡记录每年一份：从开始那年（或建立那年，早的那个）到今年都删（不存在的删了也没关系）
function logYears(data: Record<string, unknown>) {
  const now = new Date().getFullYear()
  const start = typeof data.start === 'string' ? Number(data.start.slice(0, 4)) : now
  const created = typeof data.createdAt === 'number' ? new Date(data.createdAt).getFullYear() : now
  const from = Math.min(start || now, created || now)
  return Array.from({ length: Math.max(0, now - from) + 1 }, (_, i) => from + i)
}

// 永久删除：交易里从服务器读最新的，确认还在回收站（时间也对）才删；每一批成功以后删那一批的照片。
// 删收藏夹时，回收站里属于它的项一起删（收藏夹不在了，它们也还原不了）。删任务时归档里同一个 id 的也拿掉。返回删了几项
export async function purgeTrash(rows: TrashRow[], manual: boolean, s: TrashState) {
  if (!rows.length) return 0
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('要连网才能永久删除')
  const now = Date.now()
  const months = archiveMonths()
  const done = new Set<string>()
  // 收藏夹：属于它、在回收站里的项（一起删的 + 之前单独删的），交易里读来确认
  const folderItems = (r: TrashRow) => [...new Set([...(r.itemIds ?? []), ...s.rows.filter((x) => x.kind === 'item' && x.folderId === r.id).map((x) => x.id)])]
  const wanted = rows.filter((r) => !(r.kind === 'item' && r.folderId && rows.some((f) => f.kind === 'folder' && f.id === r.folderId))) // 跟着收藏夹处理
  for (let i = 0; i < wanted.length; i += 100) {
    const part = wanted.slice(i, i + 100)
    const ok = await runTransaction(db, async (tx) => {
      const refs = new Map<string, DocumentReference>()
      for (const r of part) {
        refs.set(refOf(r).path, refOf(r))
        if (r.kind === 'folder') for (const id of folderItems(r)) refs.set(doc(col('items'), id).path, doc(col('items'), id))
      }
      const snaps = new Map<string, DocumentSnapshot>()
      for (const [path, ref] of refs) snaps.set(path, await tx.get(ref))
      const ok: TrashRow[] = []
      const monthFields = new Map<string, FieldPath[]>() // 每月一份的：同一份要拿掉的栏位合在一起写
      let folders: BinnedFolder[] | null = null
      for (const r of part) {
        const snap = snaps.get(refOf(r).path)!
        const data = (snap.data() ?? {}) as Record<string, Record<string, unknown> & unknown>
        const m = MONTH_COL[r.kind]
        if (m) {
          const mark = (data.deleted as Record<string, number> | undefined)?.[r.id]
          if (!(data[m[1]] as Record<string, unknown> | undefined)?.[r.id] || !stillPurgeable(mark, now, manual)) continue
          monthFields.set(snap.ref.path, [...(monthFields.get(snap.ref.path) ?? []), new FieldPath(m[1], r.id)]) // 记号留着
        } else if (r.kind === 'folder') {
          folders ??= (data.deletedFolders ?? []) as unknown as BinnedFolder[]
          const items = folderItems(r).map((id) => ({ id, ...(snaps.get(doc(col('items'), id).path)?.data() ?? {}) }))
          const plan = folderPurge(folders.find((x) => x.id === r.id), r.deletedAt, items, now, manual)
          if (!plan.ok) continue
          folders = folders.filter((x) => x.id !== r.id)
          for (const id of plan.itemIds) tx.delete(doc(col('items'), id))
          ok.push(...s.rows.filter((x) => x.kind === 'item' && plan.itemIds.includes(x.id))) // 它们的照片也要删
        } else {
          if (!snap.exists() || !stillPurgeable(data.deletedAt as unknown as number, now, manual)) continue
          tx.delete(snap.ref)
          if (r.kind === 'habit') for (const y of logYears(data)) tx.delete(doc(col('habitLogs'), `${r.id}_${y}`))
          // 归档里同一个 id 的（恢复备份等情况留下的）也拿掉，不然会从归档冒出来
          if (r.kind === 'task') setDocWrites(tx, () => col('taskArchive'), dropFromArchive(r.id, months, now))
        }
        ok.push(r)
      }
      for (const [path, fields] of monthFields) {
        const [first, ...rest] = fields
        tx.update(refs.get(path)!, first, deleteField(), ...rest.flatMap((f) => [f, deleteField()]))
      }
      if (folders) tx.update(meta('collections'), { deletedFolders: folders })
      return ok
    })
    // 这一批删掉了，就删这一批的照片（以后哪一批失败也不会留下删不掉的照片）
    deletePhotos(photosFreed(ok, s.rows.filter((r) => !done.has(r.key)), s.inUse))
    for (const r of ok) done.add(r.key)
  }
  return done.size
}
