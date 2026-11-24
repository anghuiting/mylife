import { arrayUnion, doc, updateDoc } from 'firebase/firestore'
import type { Goal, GoalLog } from '../types'
import { clean, col, docsSource, saveDoc, softDelete, track, useShared } from './core'

// 每个目标一份：users/{uid}/goals/{id}；deletedAt 的不显示（回收站）
const goalsCol = () => col('goals')

const goalsSrc = docsSource<Goal>(goalsCol)
export const useGoals = () => useShared(goalsSrc)

// prev = 编辑前的版本：只写改过的栏位
export const saveGoal = (g: Goal, prev?: Goal) => saveDoc(goalsCol, g, prev)
export const deleteGoal = (id: string) => softDelete(doc(goalsCol(), id))

// 改状态、进度、里程碑：只写给到的栏位；记录用 arrayUnion 加（两台设备同时加都会留下，旧的不改）
export function updateGoal(g: Goal, patch: Partial<Goal>, log?: GoalLog) {
  track(() => updateDoc(doc(goalsCol(), g.id), clean({ ...patch, updatedAt: Date.now(), ...(log ? { log: arrayUnion(log) } : {}) })))
}
