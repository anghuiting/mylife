import { useState, type ReactNode } from 'react'
import { addDays, dateLabel } from '../lib/dates'
import { changes } from '../lib/sync'
import { addCategory, addTask, deleteTask, updateTask } from '../store'
import type { Category, Repeat, Task } from '../types'
import { btn, chip, input, Sheet } from '../ui'
import { GoalChips, usePickableGoals } from './GoalPicker'

const REPEATS: [Repeat, string][] = [['none', '不重复'], ['daily', '每天'], ['weekly', '每周'], ['monthly', '每月'], ['yearly', '每年']]

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="w-10 shrink-0 pt-1.5 text-sm text-muted">{name}</span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">{children}</div>
    </div>
  )
}

// 选日期：外面是一个按钮样式，里面盖一个透明的系统日期选择器
export function DatePick({ value, on, today, onPick }: { value: string | null; on: boolean; today: string; onPick: (d: string) => void }) {
  return (
    <label className={chip(on) + ' relative'}>
      {on && value ? dateLabel(value, today) : '选日期'}
      <input
        type="date"
        className="absolute inset-0 opacity-0"
        value={value ?? ''}
        onClick={(e) => e.currentTarget.showPicker?.()}
        onChange={(e) => e.target.value && onPick(e.target.value)}
      />
    </label>
  )
}

// task.id 是空的 = 新的（快速添加用），存好时 onSaved
export default function TaskSheet({ task, cats, today, onClose, onSaved }: { task: Task; cats: Category[]; today: string; onClose: () => void; onSaved?: (id: string, title: string) => void }) {
  const [f, setF] = useState(task)
  const goals = usePickableGoals(task.goalId)
  const set = (p: Partial<Task>) => setF({ ...f, ...p })
  const tomorrow = addDays(today, 1)
  const when = f.date === today ? 'today' : f.date === tomorrow ? 'tomorrow' : f.date ? 'pick' : f.someday ? 'someday' : 'inbox'

  function save() {
    if (!f.title.trim()) return
    const next = { ...f, title: f.title.trim(), repeat: f.date ? f.repeat : 'none' }
    if (!task.id) {
      const id = addTask({ ...next, createdAt: Date.now() })
      onSaved?.(id, next.title)
    }
    // 只送改过的栏位：另一台设备同时改了别的栏位不会被盖掉
    else updateTask(task, changes(task, next))
    onClose()
  }

  function newCategory() {
    const name = prompt('新分类的名称')?.trim()
    if (!name || cats.some((c) => c.name === name)) return
    addCategory(cats, name)
    set({ category: name })
  }

  return (
    <Sheet onClose={onClose}>
      <input
        className="w-full bg-transparent font-title text-2xl outline-none"
        value={f.title}
        autoFocus={!task.id}
        onChange={(e) => set({ title: e.target.value })}
        placeholder="任务名称"
      />
      <textarea
        className={input + ' mt-3'}
        rows={2}
        value={f.notes}
        onChange={(e) => set({ notes: e.target.value })}
        placeholder="备注"
      />

      <div className="mt-3">
        <Field name="日期">
          <button className={chip(when === 'today')} onClick={() => set({ date: today, someday: false })}>今天</button>
          <button className={chip(when === 'tomorrow')} onClick={() => set({ date: tomorrow, someday: false })}>明天</button>
          <DatePick value={f.date} on={when === 'pick'} today={today} onPick={(date) => set({ date, someday: false })} />
          <button className={chip(when === 'inbox')} onClick={() => set({ date: null, someday: false })}>收件箱</button>
          <button className={chip(when === 'someday')} onClick={() => set({ date: null, someday: true })}>以后再说</button>
        </Field>
        <Field name="重复">
          <select
            className={input + ' w-auto py-1.5'}
            value={f.date ? f.repeat : 'none'}
            disabled={!f.date}
            onChange={(e) => set({ repeat: e.target.value as Repeat })}
          >
            {REPEATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {!f.date && <span className="pt-2 text-xs text-muted">先选日期才能重复</span>}
        </Field>
        <Field name="分类">
          {cats.map((c) => (
            <button key={c.name} className={chip(f.category === c.name)} onClick={() => set({ category: f.category === c.name ? null : c.name })}>
              <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
          <button className={chip(false)} onClick={newCategory}>＋ 新分类</button>
        </Field>
        {goals.length > 0 && (
          <Field name="目标">
            <GoalChips goals={goals} value={f.goalId} onChange={(goalId) => set({ goalId })} />
          </Field>
        )}
        <Field name="重要">
          <button className={chip(f.important)} onClick={() => set({ important: !f.important })}>
            {f.important ? '★ 重要' : '☆ 普通'}
          </button>
        </Field>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <div className="flex gap-4 text-sm text-muted">
          {task.id && task.status === 'open' && (
            <button onClick={() => { updateTask(task, { status: 'cancelled', closedAt: Date.now() }); onClose() }}>取消任务</button>
          )}
          {task.id && <button onClick={() => { if (confirm('删除这个任务？30 天内可以在首页「回收站」还原。')) { deleteTask(task); onClose() } }}>删除</button>}
        </div>
        <button className={btn} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}
