import { useState } from 'react'
import { defaultPeriod, dueOutside, goalLog, LEVELS, LINK_BY, progressOf, switchPeriod, validPeriod } from '../lib/goals'
import type { FieldWrite } from '../lib/sync'
import { newId, saveGoal, updateGoal } from '../store'
import type { Goal, GoalProgress, LinkBy } from '../types'
import { btn, chip, EmojiInput, Field, input, Sheet } from '../ui'
import { DatePick } from './TaskSheet'

export const blankGoal = (today: string): Goal => ({
  id: '', title: '', emoji: '🎯', note: '', level: 'year', period: defaultPeriod('year', today), due: null, status: 'doing',
  progress: { type: 'manual', pct: 0 }, milestones: {}, log: [], createdAt: 0, updatedAt: 0,
})

const KINDS: [GoalProgress['type'], string, string][] = [
  ['manual', '手动', '自己拉到几 %'],
  ['number', '数字', '例如体重 72 → 65 kg'],
  ['milestones', '里程碑', '完成几个算几成'],
  ['linked', '关联', '按关联的任务、习惯或存钱目标自动算'],
]

// 设定里的栏位（进度、状态、里程碑、记录在详情里改）
const SETTINGS = ['title', 'emoji', 'note', 'level', 'period', 'due'] as const

const num = (s: string) => (s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : null)

// 新目标 / 编辑目标的设定
export default function GoalSheet({ goal, today, onClose }: { goal: Goal; today: string; onClose: () => void }) {
  const [f, setF] = useState(goal)
  const set = (p: Partial<Goal>) => setF({ ...f, ...p })
  const p = goal.progress.type === 'number' ? goal.progress : null
  const [start, setStart] = useState(p ? String(p.start) : '')
  const [target, setTarget] = useState(p ? String(p.target) : '')
  const [unit, setUnit] = useState(p?.unit ?? '')
  const [kind, setKind] = useState(goal.progress.type)
  const [by, setBy] = useState<LinkBy>(goal.progress.type === 'linked' ? goal.progress.by : 'tasks')
  const numOk = kind !== 'number' || (num(start) !== null && num(target) !== null && num(start) !== num(target))
  const periodOk = validPeriod(f.level, f.period)
  const ok = !!f.title.trim() && numOk && periodOk

  // 进度：换了方式整份换（手动的从现在的进度开始）；数字方式没换，只写改过的起点、目标、单位（另一台设备更新的「现在」不会被盖掉）
  function progressWrites(): FieldWrite[] {
    if (kind !== goal.progress.type || !goal.id) {
      const s = num(start)!
      const next: GoalProgress =
        kind === 'number' ? { type: 'number', start: s, current: s, target: num(target)!, unit: unit.trim() }
        : kind === 'manual' ? { type: 'manual', pct: Math.round(progressOf(goal) * 100) }
        : kind === 'linked' ? { type: 'linked', by }
        : { type: 'milestones' }
      return [{ path: ['progress'], value: next }]
    }
    if (goal.progress.type === 'linked') return by !== goal.progress.by ? [{ path: ['progress', 'by'], value: by }] : []
    if (!p) return []
    const changed: [string, unknown, unknown][] = [['start', num(start), p.start], ['target', num(target), p.target], ['unit', unit.trim(), p.unit]]
    return changed.filter(([, now, was]) => now !== was).map(([k, now]) => ({ path: ['progress', k], value: now }))
  }

  const edited = { ...f, title: f.title.trim(), note: f.note.trim() }
  const settingWrites = (): FieldWrite[] => SETTINGS.filter((k) => edited[k] !== goal[k]).map((k) => ({ path: [k], value: edited[k] }))
  const numEdited = !!p && (start !== String(p.start) || target !== String(p.target) || unit.trim() !== p.unit)
  const byEdited = goal.progress.type === 'linked' && by !== goal.progress.by
  const dirty = goal.id ? settingWrites().length > 0 || kind !== goal.progress.type || numEdited || byEdited : !!(f.title.trim() || f.note.trim())

  function save() {
    if (!ok) return
    if (goal.id) {
      const writes = [...settingWrites(), ...progressWrites()]
      if (writes.length) updateGoal(goal, writes)
    } else {
      const now = Date.now()
      const progress = progressWrites()[0].value as GoalProgress
      saveGoal({ ...edited, progress, createdAt: now, updatedAt: now, log: [goalLog('status', today, newId(), { status: edited.status, note: '开始' })] })
    }
    onClose()
  }

  // 点面板外面、按 Esc、按返回键关掉时：改过就先问
  function close() {
    if (dirty && !confirm('还没保存，确定不要了吗？')) return
    onClose()
  }

  return (
    <Sheet title={goal.id ? '编辑目标' : '新目标'} onClose={close}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="比如 跑完半程马拉松" />
      </div>

      <Field name="层级">
        <div className="flex flex-wrap gap-2">
          {LEVELS.map(([lv, name]) => (
            <button key={lv} className={chip(f.level === lv)} onClick={() => f.level !== lv && set({ level: lv, period: switchPeriod(lv, f.period, today) })}>
              {name}
            </button>
          ))}
        </div>
        {f.level === 'year' && (
          <div className="mt-2 flex items-center gap-2">
            <input className={input + ' w-28!'} inputMode="numeric" value={f.period ?? ''} placeholder={today.slice(0, 4)} onChange={(e) => set({ period: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
            <span className="text-sm text-muted">年</span>
          </div>
        )}
        {f.level === 'month' && <input type="month" className={input + ' mt-2'} value={f.period ?? ''} placeholder={today.slice(0, 7)} onChange={(e) => set({ period: e.target.value || null })} />}
        {!periodOk && <p className="mt-1 text-xs text-muted">{f.level === 'year' ? '年份写 4 位数字，例如 2027' : '选一个月份，例如 2026-12'}</p>}
      </Field>

      <Field name="截止日期">
        <div className="flex flex-wrap gap-2">
          <button className={chip(!f.due)} onClick={() => set({ due: null })}>{f.level === 'life' ? '不设' : f.level === 'year' ? '年底' : '月底'}</button>
          <DatePick value={f.due} on={!!f.due} today={today} onPick={(due) => set({ due })} />
        </div>
        {dueOutside(f.level, f.period, f.due) && <p className="mt-1 text-xs text-muted">这个日期不在{f.level === 'year' ? '这一年' : '这个月'}里，可以再确认一下</p>}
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
        {kind === 'linked' && (
          <>
            <div className="mt-2 flex flex-wrap gap-2">
              {LINK_BY.map(([b, name]) => (
                <button key={b} className={chip(by === b) + ' px-3! py-1! text-xs'} onClick={() => setBy(b)}>
                  按{name}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">{LINK_BY.find(([b]) => b === by)![2]}。在目标详情里关联。</p>
          </>
        )}
      </Field>

      <Field name="描述">
        <textarea className={input + ' min-h-24'} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="为什么想做到、怎么算做到（可以不写）" />
      </Field>

      <button className={btn + ' mt-6 w-full'} disabled={!ok} onClick={save}>保存</button>
    </Sheet>
  )
}
