import { useState } from 'react'
import { addDays } from '../lib/dates'
import { describe, ruleOn, switchKind } from '../lib/habits'
import { sameValue } from '../lib/wellness'
import { changes } from '../lib/sync'
import { graphemes } from '../lib/text'
import { addCategory, addHabit, editHabit, type HabitInput } from '../store'
import type { Category, Habit, HabitKind, Schedule } from '../types'
import { btn, chip, EmojiPicker, Field, input, label, Sheet } from '../ui'
import { GoalChips, usePickableGoals } from './GoalPicker'

// 按字（grapheme）拆开，组合 emoji（比如 🏋️）不会被拆坏
const split = graphemes

const EMOJI: [string, string[]][] = [
  ['健康', split('💧🏃🏋️🧘🚶🥗🍎😴🦷💊🚴🏊🥛🚭⚖️🤸')],
  ['心态', split('📝🙏🌿☀️💭😊🫶🌙')],
  ['生活', split('🧹🛏️🪴🍳💰📵🌅🧺')],
  ['学习', split('📖✍️🎹🗣️💻🎨🎸📚')],
]

const KINDS: [HabitKind, string][] = [['check', '打勾'], ['count', '数量'], ['duration', '时长']]
const SCHEDULES: [Schedule['type'], string][] = [['daily', '每天'], ['days', '每周固定几天'], ['weekly', '每周几次']]
const WEEKDAYS: [number, string][] = [[1, '一'], [2, '二'], [3, '三'], [4, '四'], [5, '五'], [6, '六'], [0, '日']]

type Form = Omit<HabitInput, 'schedule'>

const BLANK: Form = { name: '', emoji: '🌱', category: null, kind: 'check', target: 1, unit: '', goalId: null }


export default function HabitSheet({ habit, cats, today, onClose }: { habit: Habit | null; cats: Category[]; today: string; onClose: () => void }) {
  const [f, setF] = useState<Form>(() => {
    if (!habit) return BLANK
    const { name, emoji, category, kind, target, unit } = habit
    return { name, emoji, category, kind, target, unit, goalId: habit.goalId } // 旧习惯没有 goalId：照旧，没改就不写
  })
  const goals = usePickableGoals(habit?.goalId)
  const [sched, setSched] = useState<Schedule['type']>(habit?.schedule.type ?? 'daily')
  const [days, setDays] = useState(habit?.schedule.type === 'days' ? habit.schedule.days : [1, 3, 5])
  const [times, setTimes] = useState(habit?.schedule.type === 'weekly' ? habit.schedule.times : 3)
  const [picking, setPicking] = useState(false)
  const set = (p: Partial<Form>) => setF({ ...f, ...p })

  const ok = !!f.name.trim() && f.target >= 1 && (sched !== 'days' || days.length > 0) && (sched !== 'weekly' || (times >= 1 && times <= 7))

  function newCategory() {
    const name = prompt('新分类的名称')?.trim()
    if (!name || cats.some((c) => c.name === name)) return
    addCategory(cats, name, 'habitCategories')
    set({ category: name })
  }

  const schedule: Schedule = sched === 'days' ? { type: 'days', days } : sched === 'weekly' ? { type: 'weekly', times } : { type: 'daily' }
  // 改了安排或每天目标：以前的日子照旧按原来的算（今天才开始的习惯没有以前）
  const yesterday = addDays(today, -1)
  const before = habit && yesterday >= habit.start ? ruleOn(habit, yesterday) : null
  const ruleNote = habit && before && (!sameValue(habit.schedule, schedule) || habit.target !== f.target) ? describe(before) : null

  function save() {
    if (!ok) return
    const data = { ...f, name: f.name.trim(), unit: f.unit.trim(), schedule }
    if (habit) editHabit(habit, changes(habit, { ...habit, ...data }), today) // 只送改过的栏位
    else addHabit(data, today)
    onClose()
  }

  return (
    <Sheet title={habit ? '编辑习惯' : '新习惯'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <button
          aria-label="选 emoji"
          className="grid size-16 shrink-0 place-items-center rounded-full bg-lav-soft text-[34px]"
          onClick={() => setPicking(true)}
        >
          {f.emoji}
        </button>
        <input className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="习惯名称" />
      </div>
      {picking && <EmojiPicker value={f.emoji} onPick={(emoji) => { set({ emoji }); setPicking(false) }} onClose={() => setPicking(false)} />}

      {EMOJI.map(([group, list]) => (
        <div key={group}>
          <p className="mt-3 text-[11px] tracking-[0.15em] text-muted">{group}</p>
          <div className="mt-1 grid grid-cols-8 gap-1">
            {list.map((e) => (
              <button
                key={e}
                className={`h-10 rounded-xl text-[22px] ${f.emoji === e ? 'bg-lav-soft outline-2 outline-lav' : ''}`}
                onClick={() => set({ emoji: e })}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="mt-2 text-xs text-muted">想用别的 emoji：点上面的大圆圈，可以从全部 emoji 里选或搜索</p>

      <Field name="分类">
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <button key={c.name} className={chip(f.category === c.name)} onClick={() => set({ category: f.category === c.name ? null : c.name })}>
              <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
          <button aria-label="新分类" className={chip(false)} onClick={newCategory}>＋</button>
        </div>
      </Field>

      {goals.length > 0 && (
        <Field name="目标">
          <GoalChips goals={goals} value={f.goalId} onChange={(goalId) => set({ goalId })} />
        </Field>
      )}

      <Field name="记录方式">
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([k, name]) => (
            <button key={k} className={chip(f.kind === k)} onClick={() => setF(switchKind(f, k))}>{name}</button>
          ))}
        </div>
      </Field>

      {f.kind !== 'check' && (
        <Field name={sched === 'daily' ? '每天目标' : '每次目标'}>
          <div className="flex items-center gap-2">
            <span className="w-24 shrink-0">
              <input
                className={input}
                type="number"
                inputMode="numeric"
                min={1}
                value={f.target || ''}
                onChange={(e) => set({ target: Number(e.target.value) || 0 })}
              />
            </span>
            {f.kind === 'duration' ? (
              <span className="text-muted">分钟</span>
            ) : (
              <input className={input} value={f.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="单位，比如 杯、页" />
            )}
          </div>
        </Field>
      )}

      <Field name="安排">
        <div className="flex flex-wrap gap-2">
          {SCHEDULES.map(([s, name]) => (
            <button key={s} className={chip(sched === s)} onClick={() => setSched(s)}>{name}</button>
          ))}
        </div>
        {sched === 'days' && (
          <div className="mt-3 flex gap-1.5">
            {WEEKDAYS.map(([d, name]) => (
              <button
                key={d}
                className={`grid size-9 place-items-center rounded-full text-sm ${days.includes(d) ? 'bg-lav text-on-lav' : 'bg-paper text-muted shadow-soft'}`}
                onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {sched === 'weekly' && (
          <div className="mt-3 flex items-center gap-2">
            <span className="text-muted">每周</span>
            <span className="w-20 shrink-0">
              <input
                className={input}
                type="number"
                inputMode="numeric"
                min={1}
                max={7}
                value={times || ''}
                onChange={(e) => setTimes(Number(e.target.value) || 0)}
              />
            </span>
            <span className="text-muted">次，哪天做都行</span>
          </div>
        )}
      </Field>
      {ruleNote && <p className="mt-4 rounded-2xl bg-lav-soft px-4 py-3 text-sm leading-relaxed text-lav-deep">从今天起用新的安排。以前的日子照旧按「{ruleNote}」算，以前的完成率不会变。</p>}

      <button className={btn + ' mt-6 w-full'} disabled={!ok} onClick={save}>保存</button>
    </Sheet>
  )
}
