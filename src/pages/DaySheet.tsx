import { useState } from 'react'
import { dateLabel } from '../lib/dates'
import { buildLog, ruleOn } from '../lib/habits'
import { setDayLog } from '../store'
import type { DayLog, Habit } from '../types'
import { btn, chip, input, label, Sheet } from '../ui'

// 改某一天的记录：补记、跳过、写备注
export default function DaySheet({ habit, date, log, today, onClose }: { habit: Habit; date: string; log: DayLog | undefined; today: string; onClose: () => void }) {
  const [v, setV] = useState(log?.v ?? 0)
  const [skip, setSkip] = useState(!!log?.skip)
  const [note, setNote] = useState(log?.note ?? '')
  const step = habit.kind === 'duration' ? 5 : 1
  if (date > today) return null

  function save() {
    setDayLog(habit, date, buildLog(v, skip, note))
    onClose()
  }

  const round = 'grid size-12 place-items-center rounded-full bg-lav-soft text-2xl text-lav-deep'

  return (
    <Sheet onClose={onClose}>
      <h2 className="font-title text-2xl">{habit.emoji} {habit.name} · {dateLabel(date, today)}</h2>
      <p className="mt-1 text-sm text-muted">可以改任何一天，忘了打卡也能补上</p>

      {habit.kind === 'check' ? (
        <div className="mt-5 flex gap-2">
          <button className={chip(v > 0)} onClick={() => setV(1)}>做了</button>
          <button className={chip(v === 0)} onClick={() => setV(0)}>没做</button>
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-center gap-6">
          <button aria-label="减少" className={round} onClick={() => setV(Math.max(0, v - step))}>−</button>
          <div className="text-center">
            <input
              className="w-28 bg-transparent text-center font-title text-5xl outline-none"
              type="number"
              inputMode="numeric"
              min={0}
              value={v}
              onChange={(e) => setV(Math.max(0, Number(e.target.value) || 0))}
            />
            <span className="block text-sm text-muted">/ {ruleOn(habit, date, today).target} {habit.unit}</span>
          </div>
          <button aria-label="增加" className={round} onClick={() => setV(v + step)}>＋</button>
        </div>
      )}

      <p className={label + ' mt-5 mb-2'}>备注</p>
      <input className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="比如：下午开会忘了喝" />

      <p className={label + ' mt-5 mb-2'}>这天</p>
      <div className="flex flex-wrap gap-2">
        <button className={chip(!skip)} onClick={() => setSkip(false)}>照常记录</button>
        <button className={chip(skip)} onClick={() => setSkip(true)}>跳过（不算失败）</button>
      </div>

      <button className={btn + ' mt-6 w-full'} onClick={save}>保存</button>
    </Sheet>
  )
}
