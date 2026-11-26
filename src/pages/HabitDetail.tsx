import { useEffect, useState } from 'react'
import { dateLabel, fromISO, monthStart } from '../lib/dates'
import { describe, heatmap, monthlyTrend, pauseFrom, ruleOn, summary, weeklyTrend, type Cell } from '../lib/habits'
import { deleteHabit, pauseHabit, resumeHabit } from '../store'
import type { Category, Habit, Logs } from '../types'
import { card, EmojiCircle, label, Section } from '../ui'
import DaySheet from './DaySheet'
import HabitSheet from './HabitSheet'

// 跟着主题：没做 → 做完，一格比一格深
const COLORS = ['var(--color-line)', ...[30, 55, 80].map((p) => `color-mix(in srgb, var(--color-lav-deep) ${p}%, var(--color-line))`), 'var(--color-lav-deep)']
const SKIPPED = 'repeating-linear-gradient(45deg,var(--color-muted) 0 1px,var(--color-cream) 1px 2px)'
const pct = (r: number | null) => (r === null ? '—' : String(Math.round(r * 100)))
const month = (s: string) => fromISO(s).getMonth() + 1

function Heatmap({ cols, today, onPick }: { cols: Cell[][]; today: string; onPick: (date: string) => void }) {
  // 月份标在每月第一列下面；太挤，隔一个月标一次，保证本月有标
  const starts = cols.map((c, w) => (w > 0 && month(c[0].date) !== month(cols[w - 1][0].date) ? w : -1)).filter((w) => w >= 0)
  const shown = starts.filter((_, i) => (starts.length - 1 - i) % 2 === 0)
  return (
    <>
      <div className="mt-3 grid grid-flow-col grid-rows-7 gap-[2px]" style={{ gridAutoColumns: '1fr' }}>
        {cols.flat().map((c) => (
          <button
            key={c.date}
            aria-label={c.date}
            disabled={c.date > today}
            className="aspect-square rounded-[2px]"
            style={{ background: c.skipped ? SKIPPED : c.level === null ? 'transparent' : COLORS[c.level] }}
            onClick={() => onPick(c.date)}
          />
        ))}
      </div>
      <div className="relative mt-1 h-3 text-[10px] text-muted">
        {shown.map((w) => (
          <span key={w} className="absolute" style={{ left: `${(w / cols.length) * 100}%` }}>{month(cols[w][0].date)}月</span>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1 text-[11px] text-muted">
        少{COLORS.map((c) => <i key={c} className="inline-block size-2.5 rounded-[2px]" style={{ background: c }} />)}多
        <span className="ml-auto flex items-center gap-1">跳过的天 <i className="inline-block size-2.5 rounded-[2px]" style={{ background: SKIPPED }} /></span>
      </div>
    </>
  )
}

function Bars({ values, left, right }: { values: (number | null)[]; left: string; right: string }) {
  return (
    <>
      <div className="mt-3 flex h-24 items-end gap-1.5">
        {values.map((v, i) => (
          <div
            key={i}
            className={`flex-1 rounded-t ${i === values.length - 1 ? 'bg-lav-deep' : 'bg-lav-edge'}`}
            style={{ height: v === null ? 0 : `${Math.max(v * 100, 3)}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted"><span>{left}</span><span>{right}</span></div>
    </>
  )
}

export default function HabitDetail({ habit, logs, cats, today, onBack }: { habit: Habit; logs: Logs; cats: Category[]; today: string; onBack: () => void }) {
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  // 用大括号：新的 Chrome 里 scrollTo 会回传 Promise，直接回传会被 React 当成清理函数而出错
  useEffect(() => {
    scrollTo(0, 0)
  }, [])

  const s = summary(habit, logs, today)
  const paused = habit.pauses.some((p) => p.to === null)
  const weeks = weeklyTrend(habit, logs, today)
  const months = monthlyTrend(habit, logs, today)
  const cols = heatmap(habit, logs, today)
  const entries = Object.entries(logs).filter(([d]) => d <= today).sort((a, b) => b[0].localeCompare(a[0]))

  const tiles: [string, string, string][] = [
    ['连续', String(s.current), s.unit],
    ['最长连续', String(s.longest), s.unit],
    [s.recentLabel, pct(s.recent), s.recent === null ? '' : '%'],
    ['全部', pct(s.all), s.all === null ? '' : '%'],
  ]

  // 那一天的目标：改过每天目标的话，以前的天照旧按原来的（见 lib/habits 的 ruleOn）
  function value(v: number, skip: boolean | undefined, d: string) {
    if (skip) return '跳过'
    if (habit.kind === 'check') return v ? '做了 ✓' : '没做'
    const { target } = ruleOn(habit, d, today)
    return `${v}/${target} ${habit.unit}${v >= target ? ' ✓' : ''}`
  }

  function remove() {
    if (!confirm('删除这个习惯？打卡记录会一起留着，30 天内可以在首页「回收站」还原。')) return
    deleteHabit(habit.id)
    onBack()
  }

  const action = 'flex-1 rounded-full bg-paper py-2.5 text-sm shadow-soft'

  return (
    <>
      <button className="pt-8 text-sm text-muted" onClick={onBack}>← 习惯</button>
      <header className="mt-4 flex items-center gap-4">
        <EmojiCircle emoji={habit.emoji} size={60} />
        <div className="min-w-0">
          <h1 className="break-words font-title text-4xl">{habit.name}</h1>
          <p className="text-sm text-muted">{[habit.category, describe(habit), paused && '已暂停'].filter(Boolean).join(' · ')}</p>
        </div>
      </header>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {tiles.map(([name, n, unit]) => (
          <div key={name} className={card + ' px-4 py-3'}>
            <p className={label}>{name}</p>
            <p className="font-title text-3xl">{n}<small className="ml-0.5 font-sans text-sm text-muted">{unit}</small></p>
          </div>
        ))}
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>过去一年</p>
        <Heatmap cols={cols} today={today} onPick={setDay} />
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>每周完成率 · 近 12 周</p>
        <Bars values={weeks} left={`${month(cols[41][0].date)}月`} right="本周" />
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>每月完成率 · 近 12 个月</p>
        <Bars values={months} left={`${month(monthStart(today, 11))}月`} right="本月" />
      </div>

      {entries.length > 0 && (
        <Section title="记录">
          {(more ? entries : entries.slice(0, 30)).map(([d, log]) => (
            <li key={d}>
              <button className="flex w-full gap-3 py-3 text-left text-sm" onClick={() => setDay(d)}>
                <span className="w-16 shrink-0 text-muted">{dateLabel(d, today)}</span>
                <span className="min-w-0 flex-1">
                  <span className={log.skip ? 'text-muted' : ''}>{value(log.v, log.skip, d)}</span>
                  {log.note && <span className="mt-0.5 line-clamp-2 break-words text-xs text-muted">{log.note}</span>}
                </span>
              </button>
            </li>
          ))}
        </Section>
      )}
      {!more && entries.length > 30 && (
        <button className="mt-3 text-sm text-muted" onClick={() => setMore(true)}>显示更多（共 {entries.length} 条）</button>
      )}

      <div className="mt-6 flex gap-3">
        <button className={action} onClick={() => setEditing(true)}>编辑</button>
        <button className={action} onClick={() => (paused ? resumeHabit(habit, today) : pauseHabit(habit, pauseFrom(habit, logs, today)))}>{paused ? '继续' : '暂停'}</button>
        <button className={action + ' text-bad'} onClick={remove}>删除</button>
      </div>

      {editing && <HabitSheet habit={habit} cats={cats} today={today} onClose={() => setEditing(false)} />}
      {day && <DaySheet key={day} habit={habit} date={day} log={logs[day]} today={today} onClose={() => setDay(null)} />}
    </>
  )
}
