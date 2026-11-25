import { deleteField, doc, FieldPath, writeBatch } from 'firebase/firestore'
import { useMemo } from 'react'
import { db } from '../firebase'
import { isDone } from '../lib/collections'
import { docLabel, docSizes, duplicates, folderOrphans, goalOrphans, healthIssues, incomplete, recipeOrphans, type Broken, type GoalRef, type Issue } from '../lib/health'
import { photoBytes } from '../lib/journal'
import { orNull } from '../lib/text'
import type { Folder, Item, SavingGoal, Task } from '../types'
import { useSystemInfo } from './backup'
import { useCollections, useItems, saveItem } from './collections'
import { col, meta, track, useRawDocs, useSyncStatus, writeFields } from './core'
import { useFoodLog } from './diet'
import { useEvents } from './events'
import { saveSavingGoal, useSavingGoals, useTxs } from './finance'
import { useGoals } from './goals'
import { updateHabit, useHabits } from './habits'
import { useEntries } from './journal'
import { useMeals } from './meals'
import { useRecipes } from './recipes'
import { updateTask, useTasks } from './tasks'
import { useTrash } from './trash'

// 资料健康：规则在 lib/health；这里把要用的资料凑齐，加上要按了才做的修正

export type Health = { photoBytes: number; largest: { label: string; bytes: number } | null; lastBackup: number | null; issues: Issue[]; checked: string[] }

// 每一项都读到了才算（不然还没读到就会说「都没问题」）；每一项检查各自出错只少那一项
export function useHealth(): Health | null {
  const tasks = useTasks()
  const habits = useHabits()
  const savings = useSavingGoals()
  const goals = useGoals()
  const trash = useTrash()
  const items = useItems()
  const collections = useCollections()
  const meals = useMeals()
  const recipes = useRecipes()
  const txs = useTxs()
  const entries = useEntries()
  const events = useEvents()
  const foods = useFoodLog()
  const system = useSystemInfo()
  const sync = useSyncStatus()
  const raw = useRawDocs()
  return useMemo(() => {
    if (!tasks || !habits || !savings || !goals || !trash || !items || !collections || !meals || !recipes || !txs || !entries || !events || !foods || !system) return null
    const binned = (kind: string) => new Set(trash.rows.filter((r) => r.kind === kind).map((r) => r.id))
    const biggest = orNull(() => {
      const top = docSizes(raw)[0]
      return top ? { label: docLabel(top.name, top.id, raw[top.name].find((d) => d.id === top.id)?.data(), habits), bytes: top.bytes } : null
    })
    const checks = {
      goals: orNull(() => goalOrphans({ tasks, habits, savings, goals: goals.map((g) => g.id), binnedGoals: binned('goal') })),
      folders: orNull(() => folderOrphans(items, collections.folders, collections.deletedFolders ?? [])),
      recipes: orNull(() => recipeOrphans(meals, recipes.map((r) => r.id), binned('recipe'))),
      dups: orNull(() => duplicates({ txs, tasks, entries, events, foods }, system.ignored)),
      incomplete: orNull(() => incomplete(raw)),
    }
    const names: [keyof typeof checks, string][] = [['goals', '目标的关联'], ['folders', '收藏的收藏夹'], ['recipes', '餐单的食谱'], ['dups', '记重的资料'], ['incomplete', '不完整的资料']]
    const photos = orNull(() => photoBytes([...entries, ...items, ...recipes])) ?? 0
    const issues = orNull(() =>
      healthIssues({
        photoBytes: photos, largest: biggest, lastBackup: system.lastBackup, now: Date.now(), syncErrors: sync.errors.length,
        goals: checks.goals ?? [], folders: checks.folders ?? [], recipes: checks.recipes ?? [], dups: checks.dups ?? [], incomplete: checks.incomplete ?? [],
      }),
    ) ?? []
    return { photoBytes: photos, largest: biggest, lastBackup: system.lastBackup, issues, checked: names.filter(([k]) => checks[k]?.length === 0).map(([, n]) => n) }
  }, [tasks, habits, savings, goals, trash, items, collections, meals, recipes, txs, entries, events, foods, system, sync, raw])
}

// 关联的目标永久删除了：把它们的目标清掉
export function clearGoalLinks(refs: GoalRef[], tasks: Task[], savings: SavingGoal[]) {
  for (const r of refs) {
    if (r.kind === 'habit') updateHabit(r.id, { goalId: null })
    else if (r.kind === 'task') {
      const t = tasks.find((x) => x.id === r.id)
      if (t) updateTask(t, { goalId: null })
    } else {
      const s = savings.find((x) => x.id === r.id)
      if (s) saveSavingGoal({ ...s, goalId: null }, s)
    }
  }
}

// 找不到收藏夹的收藏放进一个收藏夹：状态不在新收藏夹里的清掉
export function moveToFolder(items: Item[], folder: Folder) {
  for (const i of items) {
    const status = i.status && folder.statuses.includes(i.status) ? i.status : null
    saveItem({ ...i, folderId: folder.id, status, doneAt: isDone(folder, status) ? i.doneAt : null }, i)
  }
}

// 不完整的资料一批删掉：每条一份的删整份，每月一份的只删那一条（删除记号留着）
export function cleanIncomplete(refs: Broken[]) {
  const batch = writeBatch(db)
  for (const r of refs) {
    const ref = doc(col(r.name), r.id)
    if (r.field && r.entry) batch.set(ref, { [r.field]: { [r.entry]: deleteField() } }, { mergeFields: [new FieldPath(r.field, r.entry)] })
    else batch.delete(ref)
  }
  track(() => batch.commit())
}

// 「不是重复」：记在 meta/system，每台设备都不再提这一组
export const ignoreDup = (key: string) => writeFields(meta('system'), [{ path: ['healthIgnore', key], value: Date.now() }])
