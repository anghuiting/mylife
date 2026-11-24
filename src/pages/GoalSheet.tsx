import { useState, type ReactNode } from 'react'
import { defaultPeriod, goalLog, LEVELS } from '../lib/goals'
import { newId, saveGoal } from '../store'
import type { Goal, GoalProgress } from '../types'
import { btn, chip, EmojiInput, input, label, Sheet } from '../ui'
import { DatePick } from './TaskSheet'

export const blankGoal = (today: string): Goal => ({
  id: '', title: '', emoji: '🎯', note: '', level: 'year', period: defaultPeriod('year', today), due: null, status: 'doing',
  progress: { type: 'manual', pct: 0 }, milestones: [], log: [], createdAt: 0, updatedAt: 0,
})

const KINDS: [GoalProgress['type'], string, string][] = [
  ['manual', '手动', '自己拉到几 %'],
  ['number', '数字', '例如体重 72 → 65 kg'],
  ['milestones', '里程碑', '完成几个算几成'],
]

const num = (s: string) => (s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : null)

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className={label + ' mb-2'}>{name}</p>
      {children}
    </div>
  )
}

// 新目标 / 编辑目标的设定；进度、状态、里程碑在详情里改
export default function GoalSheet({ goal, today, onClose }: { goal: Goal; today: string; onClose: () => void }) {
  const [f, setF] = useState(goal)
  const set = (p: Partial<Goal>) => setF({ ...f, ...p })
  const p = goal.progress.type === 'number' ? goal.progress : null
  const [start, setStart] = useState(p ? String(p.start) : '')
  const [target, setTarget] = useState(p ? String(p.target) : '')
  const [unit, setUnit] = useState(p?.unit ?? '')
  const [kind, setKind] = useState(goal.progress.type)
  const numOk = kind !== 'number' || (num(start) !== null && num(target) !== null && num(start) !== num(target))
  const periodOk = f.level === 'life' || (f.level === 'year' ? /^\d{4}$/ : /^\d{4}-\d{2}$/).test(f.period ?? '')
  const ok = !!f.title.trim() && numOk && periodOk

  function progress(): GoalProgress {
    if (kind === 'number') {
      const s = num(start)!
      // 改了起点但还没更新过：现在的值跟着起点
      const current = p && p.current !== p.start ? p.current : s
      return { type: 'number', start: s, current, target: num(target)!, unit: unit.trim() }
    }
    if (kind === 'manual') return goal.progress.type === 'manual' ? goal.progress : { type: 'manual', pct: 0 }
    return { type: 'milestones' }
  }

  function save() {
    if (!ok) return
    const next: Goal = { ...f, title: f.title.trim(), note: f.note.trim(), progress: progress(), updatedAt: Date.now() }
    if (goal.id) saveGoal(next, goal)
    else saveGoal({ ...next, createdAt: Date.now(), log: [goalLog('status', today, newId(), { status: next.status, note: '开始' })] })
    onClose()
  }

  return (
    <Sheet title={goal.id ? '编辑目标' : '新目标'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="比如 跑完半程马拉松" />
      </div>

      <Field name="层级">
        <div className="flex flex-wrap gap-2">
          {LEVELS.map(([lv, name]) => (
            <button key={lv} className={chip(f.level === lv)} onClick={() => f.level !== lv && set({ level: lv, period: defaultPeriod(lv, today) })}>
              {name}
            </button>
          ))}
        </div>
        {f.level === 'year' && (
          <div className="mt-2 flex items-center gap-2">
            <input className={input + ' w-28!'} inputMode="numeric" value={f.period ?? ''} onChange={(e) => set({ period: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
            <span className="text-sm text-muted">年</span>
          </div>
        )}
        {f.level === 'month' && <input type="month" className={input + ' mt-2'} value={f.period ?? ''} onChange={(e) => set({ period: e.target.value || null })} />}
      </Field>

      <Field name="截止日期">
        <div className="flex flex-wrap gap-2">
          <button className={chip(!f.due)} onClick={() => set({ due: null })}>{f.level === 'life' ? '不设' : f.level === 'year' ? '年底' : '月底'}</button>
          <DatePick value={f.due} on={!!f.due} today={today} onPick={(due) => set({ due })} />
        </div>
      </Field>

      <Field name="进度怎么算">
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([k, name]) => (
            <button key={k} className={chip(kind === k)} onClick={() => setKind(k)}>
              {name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{KINDS.find(([k]) => k === kind)![2]}</p>
        {kind === 'number' && (
          <div className="mt-2 grid grid-cols-3 gap-2">
            <input className={input} inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} placeholder="起点" aria-label="起点" />
            <input className={input} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="目标" aria-label="目标" />
            <input className={input} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="单位" aria-label="单位" />
          </div>
        )}
        {kind === 'number' && !numOk && start && target && <p className="mt-1 text-xs text-muted">起点和目标要是不一样的数字</p>}
      </Field>

      <Field name="描述">
        <textarea className={input + ' min-h-24'} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="为什么想做到、怎么算做到（可以不写）" />
      </Field>

      <button className={btn + ' mt-6 w-full'} disabled={!ok} onClick={save}>保存</button>
    </Sheet>
  )
}
