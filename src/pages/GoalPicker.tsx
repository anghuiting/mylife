import { isOpen } from '../lib/goals'
import { useGoals } from '../store'
import type { Goal } from '../types'
import { chip } from '../ui'

// 可以选的目标：进行中的，加上现在选着的（就算已经完成）；回收站里的不出现
export const usePickableGoals = (current: string | null | undefined) => (useGoals() ?? []).filter((g) => isOpen(g) || g.id === current)

// 属于哪个目标（最多一个）；再点一次已选的 = 不属于
export function GoalChips({ goals, value, onChange }: { goals: Goal[]; value: string | null | undefined; onChange: (id: string | null) => void }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {goals.map((g) => (
        <button key={g.id} className={chip(value === g.id) + ' max-w-full truncate'} onClick={() => onChange(value === g.id ? null : g.id)}>
          {g.emoji} {g.title}
        </button>
      ))}
    </div>
  )
}
