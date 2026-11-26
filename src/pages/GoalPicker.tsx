import { pickableGoals } from '../lib/goals'
import { useGoals } from '../store'
import type { Goal } from '../types'
import { chip } from '../ui'

// 可以选的目标：进行中的，加上现在选着的那个（见 lib/goals 的 pickableGoals）
export const usePickableGoals = (current: string | null | undefined) => pickableGoals(useGoals() ?? [], current)

// 属于哪个目标（最多一个）；选「不属于」或再点一次已选的就不属于任何目标
export function GoalChips({ goals, value, onChange }: { goals: Goal[]; value: string | null | undefined; onChange: (id: string | null) => void }) {
  const picked = goals.some((g) => g.id === value)
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      <button className={chip(!picked)} onClick={() => onChange(null)}>不属于</button>
      {goals.map((g) => (
        <button key={g.id} className={chip(value === g.id) + ' max-w-full break-words text-left'} onClick={() => onChange(value === g.id ? null : g.id)}>
          {g.emoji} {g.title}
        </button>
      ))}
    </div>
  )
}
