import { useState } from 'react'
import { dayText, eventProblem, moveStart, moveTime } from '../lib/calendar'
import { clock, nowTime } from '../lib/dates'
import { deleteEvent, saveEvent, skipOccurrence, updateEvent } from '../store'
import type { CalEvent, Repeat } from '../types'
import { btn, chip, EmojiInput, Field, input, Sheet, useToday } from '../ui'
import { DatePick } from './TaskSheet'

const REPEATS: [Repeat, string][] = [['none', '不重复'], ['daily', '每天'], ['weekly', '每周'], ['monthly', '每月'], ['yearly', '每年']]

// 日期和时间并排：320 宽也放得下（字保持 16px，iPhone 才不会放大画面）
const half = input + ' min-w-0 px-2!'

// 新增或编辑事件；event.id 是空的就是新的。occurrence 是点进来的那一次（「只删这一次」用）
export default function EventSheet({ event, occurrence, onClose, onSaved }: { event: CalEvent; occurrence: string | null; onClose: () => void; onSaved?: (id: string, title: string, date: string) => void }) {
  const today = useToday()
  const [f, setF] = useState(event)
  const [deleting, setDeleting] = useState(false)
  const set = (p: Partial<CalEvent>) => setF({ ...f, ...p })
  const allDay = f.time === null
  const problem = eventProblem(f)
  const ok = !!f.title.trim() && !problem

  const edited: CalEvent = { ...f, title: f.title.trim(), note: f.note.trim(), until: f.repeat === 'none' ? null : f.until }
  const dirty = event.id ? JSON.stringify(edited) !== JSON.stringify(event) : !!(f.title.trim() || f.note.trim())

  function save() {
    if (!ok) return
    if (event.id) updateEvent(event, edited)
    else {
      const id = saveEvent({ ...edited, createdAt: Date.now() })
      onSaved?.(id, edited.title, edited.start)
    }
    onClose()
  }

  // 点面板外面、按 Esc、按返回键关掉时：改过就先问
  function close() {
    if (dirty && !confirm('还没保存，确定不要了吗？')) return
    onClose()
  }

  // 关掉「全天」：原本有时间的用原本的；不然今天从下一个整点开始（最晚 22:00，不会跨过午夜），其他天 09:00
  function timed() {
    if (event.time !== null) return set({ time: event.time, endTime: event.endTime })
    const h = f.start === today ? Math.min(Number(nowTime().slice(0, 2)) + 1, 22) : 9
    set({ time: clock(h * 60), endTime: clock((h + 1) * 60) })
  }

  function remove() {
    if (event.repeat !== 'none') return setDeleting(true)
    if (!confirm('删除这个事件？30 天内可以在首页「回收站」还原。')) return
    deleteEvent(event.id)
    onClose()
  }

  return (
    <Sheet title={event.id ? '编辑事件' : '新事件'} onClose={close}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="比如 看牙医" />
      </div>

      <label className="mt-5 flex items-center justify-between">
        <span>全天</span>
        <input
          type="checkbox"
          className="size-5 accent-lav-deep"
          checked={allDay}
          onChange={(e) => (e.target.checked ? set({ time: null, endTime: null }) : timed())}
        />
      </label>

      <Field name="开始">
        <div className="grid grid-cols-2 gap-2">
          <input type="date" aria-label="开始日期" className={half} value={f.start} onChange={(e) => e.target.value && setF(moveStart(f, e.target.value))} />
          {!allDay && <input type="time" aria-label="开始时间" className={half} value={f.time ?? ''} onChange={(e) => e.target.value && setF(moveTime(f, e.target.value))} />}
        </div>
      </Field>
      <Field name="结束">
        <div className="grid grid-cols-2 gap-2">
          <input type="date" aria-label="结束日期" className={half} value={f.end} onChange={(e) => e.target.value && set({ end: e.target.value })} />
          {!allDay && <input type="time" aria-label="结束时间" className={half} value={f.endTime ?? ''} onChange={(e) => e.target.value && set({ endTime: e.target.value })} />}
        </div>
      </Field>

      <Field name="重复">
        <div className="flex flex-wrap gap-2">
          {REPEATS.map(([r, name]) => (
            <button key={r} className={chip(f.repeat === r) + ' px-3!'} onClick={() => set({ repeat: r })}>{name}</button>
          ))}
        </div>
        {f.repeat !== 'none' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">重复到</span>
            <button className={chip(!f.until) + ' px-3!'} onClick={() => set({ until: null })}>一直</button>
            <DatePick value={f.until} on={!!f.until} today={today} onPick={(until) => set({ until })} />
          </div>
        )}
      </Field>

      {problem && <p className="mt-3 text-xs text-muted">{problem}</p>}

      <Field name="备注">
        <textarea className={input + ' min-h-20'} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="地点、要带什么（可以不写）" />
      </Field>

      {deleting ? (
        <div className="mt-6 grid gap-2">
          {occurrence && (
            <button className={btn} onClick={() => { skipOccurrence(event.id, occurrence); onClose() }}>只删这一次（{dayText(occurrence)}）</button>
          )}
          <button className="rounded-full border border-line px-6 py-2.5" onClick={() => { deleteEvent(event.id); onClose() }}>删掉整个系列</button>
          <p className="text-center text-xs text-muted">「只删这一次」不会进回收站；整个系列 30 天内可以在首页「回收站」还原</p>
          <button className="py-2 text-sm text-muted" onClick={() => setDeleting(false)}>取消</button>
        </div>
      ) : (
        <div className="mt-6 flex items-center gap-4">
          {event.id && <button className="text-sm text-muted" onClick={remove}>删除</button>}
          <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
        </div>
      )}
    </Sheet>
  )
}
