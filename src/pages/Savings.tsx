import { useState } from 'react'
import { dateLabel, fromISO } from '../lib/dates'
import { canRemoveMove, formatMoney, savingProgress, parseMoney, saved } from '../lib/finance'
import { deleteSavingGoal, saveSavingGoal, useSavingGoals } from '../store'
import type { SavingGoal } from '../types'
import { btn, card, chip, EmojiInput, Field, input, label, Section, Sheet } from '../ui'
import { GoalChips, usePickableGoals } from './GoalPicker'
import { DatePick } from './TaskSheet'

const fullDate = (s: string) => `${fromISO(s).getFullYear()}年${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`
const pct = (g: SavingGoal) => (g.target ? Math.round((saved(g) / g.target) * 100) : 0)


function Bar({ g }: { g: SavingGoal }) {
  return (
    <span className="mt-2 block h-2 overflow-hidden rounded-full bg-line">
      <span className="block h-full rounded-full bg-good" style={{ width: `${savingProgress(g) * 100}%` }} />
    </span>
  )
}

// goal 是从列表传进来的最新数据；存入 / 取出立刻保存，名称这些按「保存」才存
function SavingSheet({ goal, today, onClose }: { goal: SavingGoal | null; today: string; onClose: () => void }) {
  const [f, setF] = useState<SavingGoal>(goal ?? { id: '', name: '', emoji: '🎯', target: 0, deadline: null, moves: [], goalId: null, createdAt: 0 })
  const [targetText, setTargetText] = useState(goal ? String(goal.target / 100) : '')
  const goals = usePickableGoals(goal?.goalId)
  const [moveText, setMoveText] = useState('')
  const [note, setNote] = useState('')
  const set = (p: Partial<SavingGoal>) => setF({ ...f, ...p })
  const target = parseMoney(targetText)
  const move = parseMoney(moveText)
  const ok = !!f.name.trim() && !!target

  function save() {
    if (!ok) return
    saveSavingGoal({ ...(goal ?? f), name: f.name.trim(), emoji: f.emoji, target: target!, deadline: f.deadline, goalId: f.goalId, createdAt: f.createdAt || Date.now() }, goal ?? undefined)
    onClose()
  }

  function addMove(sign: 1 | -1) {
    if (!goal || !move) return
    saveSavingGoal({ ...goal, moves: [...goal.moves, { date: today, amount: sign * move, note: note.trim() }] }, goal)
    setMoveText('')
    setNote('')
  }

  function removeMove(i: number) {
    if (!goal) return
    if (!canRemoveMove(goal, i)) return alert('删掉这条后已存会变成负数，请先删掉后面取出的记录。')
    if (!confirm('删除这条记录？（不会进回收站）')) return
    saveSavingGoal({ ...goal, moves: goal.moves.filter((_, j) => j !== i) }, goal)
  }

  return (
    <Sheet title={goal ? '存钱目标' : '新存钱目标'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="比如 日本旅行、应急金" />
      </div>
      <Field name="目标金额">
        <div className="flex items-center gap-2">
          <span className="text-muted">RM</span>
          <input className={input} inputMode="decimal" value={targetText} onChange={(e) => setTargetText(e.target.value)} />
        </div>
      </Field>
      <Field name="截止日期">
        <div className="flex flex-wrap gap-2">
          <button className={chip(!f.deadline)} onClick={() => set({ deadline: null })}>不设</button>
          <DatePick value={f.deadline} on={!!f.deadline} today={today} onPick={(deadline) => set({ deadline })} />
        </div>
      </Field>

      {goals.length > 0 && (
        <Field name="目标">
          <GoalChips goals={goals} value={f.goalId} onChange={(goalId) => set({ goalId })} />
        </Field>
      )}

      {goal && (
        <>
          <div className={card + ' mt-5 px-4 py-3'}>
            <p className="tabular-nums">
              已存 <span className="font-title text-2xl">{formatMoney(saved(goal))}</span>
              <span className="text-sm text-muted"> / {formatMoney(goal.target)} · {pct(goal)}%</span>
            </p>
            <Bar g={goal} />
          </div>
          <Field name="存入 / 取出">
            <div className="flex items-center gap-2">
              <span className="text-muted">RM</span>
              <input className={input} inputMode="decimal" value={moveText} onChange={(e) => setMoveText(e.target.value)} placeholder="金额" />
            </div>
            <input className={input + ' mt-2'} value={note} onChange={(e) => setNote(e.target.value)} placeholder="备注（可以不写）" />
            <div className="mt-2 flex gap-2">
              <button className={chip(false)} disabled={!move} onClick={() => addMove(1)}>＋ 存入</button>
              <button className={chip(false)} disabled={!move || saved(goal) - move < 0} onClick={() => addMove(-1)}>− 取出</button>
            </div>
            {!!move && saved(goal) - move < 0 && <p className="mt-1 text-xs text-bad">取出的比已存的多</p>}
          </Field>
          {goal.moves.length > 0 && (
            <Section title="记录">
              {goal.moves.map((m, i) => ({ m, i })).reverse().map(({ m, i }) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="w-16 shrink-0 text-muted">{dateLabel(m.date, today)}</span>
                  <span className="min-w-0 flex-1 line-clamp-2 break-words text-muted">{m.note}</span>
                  <span className={`shrink-0 tabular-nums ${m.amount > 0 ? 'text-good' : ''}`}>{m.amount > 0 ? '+' : ''}{formatMoney(m.amount)}</span>
                  <button aria-label="删除这条记录" className="shrink-0 px-1 text-muted" onClick={() => removeMove(i)}>×</button>
                </li>
              ))}
            </Section>
          )}
          <p className="mt-2 text-xs text-muted">存入 / 取出只记进度，不会改账户余额。</p>
        </>
      )}

      <div className="mt-6 flex items-center gap-4">
        {goal && <button className="text-sm text-muted" onClick={() => { if (confirm('删除这个存钱目标和它的记录？30 天内可以在首页「回收站」还原。')) { deleteSavingGoal(goal.id); onClose() } }}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}

// start：从搜索点进来时直接打开那个存钱目标
export default function Savings({ today, start }: { today: string; start?: string }) {
  const goals = useSavingGoals()
  const [open, setOpen] = useState<string | 'new' | null>(start ?? null)
  if (!goals) return null
  const opened = goals.find((g) => g.id === open) ?? null

  return (
    <>
      {goals.length ? (
        <ul className={card + ' mt-5 divide-y divide-line px-5'}>
          {goals.map((g) => (
            <li key={g.id}>
              <button className="block w-full py-3 text-left" onClick={() => setOpen(g.id)}>
                <span className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lav-soft text-lg">{g.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{g.name}</span>
                    <span className="mt-0.5 line-clamp-2 break-words text-xs text-muted">目标 {formatMoney(g.target)}{g.deadline && ` · ${fullDate(g.deadline)}前`}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {formatMoney(saved(g))}
                    <span className="block text-[11px] text-muted">{pct(g)}%</span>
                  </span>
                </span>
                <Bar g={g} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-10 text-center font-title text-xl text-muted">还没有存钱目标，比如旅行、应急金</p>
      )}
      <button className={card + ' mt-4 block w-full py-3 text-center text-lav-deep'} onClick={() => setOpen('new')}>＋ 新目标</button>

      {open && <SavingSheet key={open} goal={open === 'new' ? null : opened} today={today} onClose={() => setOpen(null)} />}
    </>
  )
}
