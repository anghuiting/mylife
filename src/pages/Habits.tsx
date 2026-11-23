import { useState } from 'react'
import { addDays, fromISO, weekday } from '../lib/dates'
import { buildLog, dayState, describe, streaks, todayList, type TodayItem } from '../lib/habits'
import { setDayLog, useHabitCategories, useHabitLogs, useHabits } from '../store'
import type { Habit, Logs } from '../types'
import { card, chip, label, Section, useToday } from '../ui'
import DaySheet from './DaySheet'
import HabitSheet from './HabitSheet'

type Tab = 'today' | 'all'

const isPaused = (h: Habit) => h.pauses.some((p) => p.to === null)

// emoji 圆圈；progress（0–1）画成外面一圈
export function EmojiCircle({ emoji, progress, done, dim, size = 46 }: { emoji: string; progress?: number; done?: boolean; dim?: boolean; size?: number }) {
  const r = 24
  const len = 2 * Math.PI * r
  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-full ${done ? 'bg-lav' : 'bg-lav-soft'} ${dim ? 'opacity-50' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.48 }}
    >
      {emoji}
      {progress !== undefined && !done && (
        <svg viewBox="0 0 52 52" className="absolute -inset-[3px] -rotate-90" style={{ width: size + 6, height: size + 6 }}>
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-line)" strokeWidth="3" />
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-lav)" strokeWidth="3" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(progress, 1))} />
        </svg>
      )}
    </span>
  )
}

// 最近 7 天的小圆点
function Week({ h, logs, today }: { h: Habit; logs: Logs; today: string }) {
  return (
    <span className="flex shrink-0 gap-1">
      {Array.from({ length: 7 }, (_, i) => {
        const s = dayState(h, logs, addDays(today, i - 6), today)
        return <span key={i} className={`size-2 rounded-full ${s === 'done' ? 'bg-lav' : s === 'partial' ? 'bg-lav/40' : 'bg-line'}`} />
      })}
    </span>
  )
}

// 今天列表的一行：点圆圈打勾、+1；点其他地方打开当天记录
function TodayRow({ item, logs, today, onOpen }: { item: TodayItem; logs: Logs; today: string; onOpen: () => void }) {
  const { habit: h, state, log, week } = item
  const v = log?.v ?? 0
  const note = log?.note ?? ''
  const skipped = state === 'skipped'
  const done = state === 'done' || !!week?.achieved
  const amount = h.kind === 'check' ? '' : `${v}/${h.target} ${h.unit}`
  let sub: string
  if (skipped) sub = '今天跳过' + (note && ` · ${note}`)
  else if (week) sub = `本周 ${week.count}/${week.times} 次` + (amount && ` · 今天 ${amount}`)
  else if (amount) sub = amount
  else {
    const n = streaks(h, logs, today).current
    sub = n ? `连续 ${n} 天` : describe(h)
  }

  const pill = 'shrink-0 rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep'
  return (
    <li className="flex items-center gap-3 py-3">
      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen}>
        <EmojiCircle emoji={h.emoji} progress={week ? week.count / week.times : v / h.target} done={done} dim={skipped} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${skipped ? 'text-muted' : ''}`}>{h.name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">{sub}</span>
        </span>
      </button>
      {skipped ? (
        <span className="shrink-0 text-sm text-muted">跳过</span>
      ) : h.kind === 'check' ? (
        <button
          aria-label={v ? '标为没做' : '完成'}
          onClick={() => setDayLog(h, today, buildLog(v ? 0 : 1, false, note))}
          className={`grid size-7 shrink-0 place-items-center rounded-full border-2 border-lav text-sm text-white ${v ? 'bg-lav' : ''}`}
        >
          {v > 0 && '✓'}
        </button>
      ) : h.kind === 'count' ? (
        <button className={pill} onClick={() => setDayLog(h, today, buildLog(v + 1, false, note))}>+1</button>
      ) : (
        <button className={pill} onClick={onOpen}>+ 分钟</button>
      )}
    </li>
  )
}

export default function Habits() {
  const habits = useHabits()
  const logs = useHabitLogs()
  const cats = useHabitCategories()
  const today = useToday()
  const [tab, setTab] = useState<Tab>('today')
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const [day, setDay] = useState<{ habit: Habit; date: string } | null>(null)

  if (!habits || !logs) return <p className="pt-24 text-center text-muted">载入中…</p>
  const d = fromISO(today)
  const sorted = [...habits].sort((a, b) => a.createdAt - b.createdAt)
  const active = sorted.filter((h) => !isPaused(h))
  const known = (h: Habit) => (cats.some((c) => c.name === h.category) ? h.category : null)
  const groups = [...cats.map((c) => c.name), null]
    .map((name) => [name ?? '其他', active.filter((h) => known(h) === name)] as const)
    .filter(([, list]) => list.length)
  const paused = sorted.filter(isPaused)
  const t = todayList(habits, logs, today)
  const empty = (text: string) => <p className="mt-10 text-center font-serif text-xl text-muted">{text}</p>

  const row = (h: Habit) => (
    <li key={h.id}>
      <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setEditing(h)}>
        <EmojiCircle emoji={h.emoji} size={40} dim={isPaused(h)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{h.name}</span>
          <span className="mt-0.5 block text-xs text-muted">{describe(h)}</span>
        </span>
        <Week h={h} logs={logs[h.id] ?? {}} today={today} />
      </button>
    </li>
  )

  return (
    <>
      <header className="pt-10">
        <p className={label}>{`TODAY · ${d.getMonth() + 1}月${d.getDate()}日 ${weekday(today)}`}</p>
        <h1 className="mt-1 font-serif text-5xl">习惯</h1>
      </header>

      <nav className="mt-5 flex gap-2 py-2">
        <button className={chip(tab === 'today')} onClick={() => setTab('today')}>今天</button>
        <button className={chip(tab === 'all')} onClick={() => setTab('all')}>
          全部习惯{habits.length > 0 && <span className="ml-1.5 opacity-70">{habits.length}</span>}
        </button>
      </nav>

      {tab === 'today' && (
        <>
          {t.total > 0 && (
            <div className={card + ' mt-5 flex items-center gap-4 px-5 py-4'}>
              <span className="font-serif text-4xl">{t.done}/{t.total}</span>
              <span className="flex-1">
                <span className={label}>今天完成</span>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-lav" style={{ width: `${(t.done / t.total) * 100}%` }} />
                </span>
              </span>
            </div>
          )}
          {t.due.length > 0 && (
            <Section title={`今天 · ${t.due.length}`}>
              {t.due.map((i) => (
                <TodayRow key={i.habit.id} item={i} logs={logs[i.habit.id] ?? {}} today={today} onOpen={() => setDay({ habit: i.habit, date: today })} />
              ))}
            </Section>
          )}
          {t.resting.length > 0 && (
            <Section title="今天休息">
              {t.resting.map((h) => (
                <li key={h.id}>
                  <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setDay({ habit: h, date: today })}>
                    <EmojiCircle emoji={h.emoji} dim />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-muted">{h.name}</span>
                      <span className="mt-0.5 block text-xs text-muted">{describe(h)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </Section>
          )}
          {!t.due.length && !t.resting.length && empty('今天没有要做的习惯')}
        </>
      )}

      {tab === 'all' &&
        (habits.length ? (
          <>
            {groups.map(([name, list]) => <Section key={name} title={name}>{list.map(row)}</Section>)}
            {paused.length > 0 && <Section title="已暂停">{paused.map(row)}</Section>}
          </>
        ) : (
          empty('还没有习惯，从一个小的开始')
        ))}

      <button className={card + ' mt-6 block w-full py-3 text-center text-lav-deep'} onClick={() => setEditing('new')}>＋ 新习惯</button>

      {day && (
        <DaySheet
          key={day.habit.id + day.date}
          habit={day.habit}
          date={day.date}
          log={logs[day.habit.id]?.[day.date]}
          today={today}
          onClose={() => setDay(null)}
        />
      )}

      {editing && (
        <HabitSheet
          key={editing === 'new' ? 'new' : editing.id}
          habit={editing === 'new' ? null : editing}
          cats={cats}
          today={today}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
