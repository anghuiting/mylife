import { arrayUnion, doc } from 'firebase/firestore'
import type { FieldWrite } from '../lib/sync'
import type { Goal, GoalLog } from '../types'
import { col, docsSource, saveDoc, softDelete, useShared, writeFields } from './core'

// 每个目标一份：users/{uid}/goals/{id}；deletedAt 的不显示（回收站）
const goalsCol = () => col('goals')

const goalsSrc = docsSource<Goal>(goalsCol, 'goal')
export const useGoals = () => useShared(goalsSrc)

// 新目标写整份
export const saveGoal = (g: Goal) => saveDoc(goalsCol, g)
export const deleteGoal = (id: string) => softDelete(doc(goalsCol(), id))

// 改目标：只写给到的栏位路径（例如一个里程碑、进度里的现在值），两台设备改不同地方都会留下；
// 记录用 arrayUnion 加，旧的不改
export function updateGoal(g: Goal, writes: FieldWrite[], log?: GoalLog) {
  const extra: FieldWrite[] = [{ path: ['updatedAt'], value: Date.now() }]
  if (log) extra.push({ path: ['log'], value: arrayUnion(log) })
  writeFields(doc(goalsCol(), g.id), [...writes, ...extra])
}
