import type { ReactNode } from 'react'
import { calendarDays, monthDay, type CalData, type Source } from '../lib/calendar'
import { dateLabel } from '../lib/dates'
import { formatMoney } from '../lib/finance'
import { progressOf, type Links } from '../lib/goals'
import { bodyToday, brief, habitsToday, lookBack, monthStats, nextDays, todaySpend, todayTasks, topGoals, type Stat } from '../lib/overview'
import { orNull } from '../lib/text'
import type { Entry, Goal, Module, Target } from '../types'
import { card, Section } from '../ui'

// 首页总览的几块：只看不改，每一行都点得进去；没有资料的那块不出现
export type Go = (m: Module, target?: Target) => void

// 今天那张卡片里，日历只放事件、记账、目标、收藏（任务、习惯、身心另外一行）
const TODAY_HIDDEN = new Set<Source>(['task', 'journal', 'health', 'habit'])

const more = 'text-muted'
const pill = (text: string) => <span className="ml-1.5 rounded-full bg-lav-soft px-1.5 py-px text-[11px] text-lav-deep">{text}</span>

// 一行：左边小标（同一类的第一行才写），中间内容，右边 ›
function Line({ k, onClick, children }: { k?: string; onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button className="flex w-full items-center gap-3 py-2.5 text-left text-sm" onClick={onClick}>
        <span className="w-8 shrink-0 text-[11px] tracking-wider text-muted">{k}</span>
        <span className="min-w-0 flex-1 truncate">{children}</span>
        <span className="shrink-0 text-muted">›</span>
      </button>
    </li>
  )
}

export function TodayCard({ data, go }: { data: CalData; go: Go }) {
  const { today } = data
  const tasks = orNull(() => todayTasks(data.tasks, today))
  const cal = orNull(() => calendarDays(data, today, today, TODAY_HIDDEN).get(today) ?? [])
  const habits = orNull(() => habitsToday(data.habits, data.logs, today))
  const spend = orNull(() => todaySpend(data.txs, today))
  const body = orNull(() => bodyToday(data.days, data.entries, today))
  const lines: ReactNode[] = []
  tasks?.list.forEach(({ task, tag }, n) =>
    lines.push(<Line key={'t' + task.id} k={n ? '' : '任务'} onClick={() => go('tasks', { id: task.id })}>{task.title}{tag && pill(tag)}</Line>),
  )
  if (tasks?.more) lines.push(<Line key="tmore" onClick={() => go('tasks')}><span className={more}>还有 {tasks.more} 件</span></Line>)
  cal?.slice(0, 4).forEach((i, n) =>
    lines.push(<Line key={i.key} k={n ? '' : '日历'} onClick={() => (i.go ? go(i.go.page, i.go.target) : go('calendar', { date: today }))}>{brief(i)}</Line>),
  )
  if (cal && cal.length > 4) lines.push(<Line key="cmore" onClick={() => go('calendar', { date: today })}><span className={more}>还有 {cal.length - 4} 件</span></Line>)
  if (habits) lines.push(<Line key="h" k="习惯" onClick={() => go('habits')}>{habits.done}/{habits.total} · {habits.left.length ? <>还没做 <span className="tracking-widest">{habits.left.join('')}</span></> : '都做完了'}</Line>)
  if (spend) lines.push(<Line key="s" k="支出" onClick={() => go('finance')}>今天 {formatMoney(spend)}</Line>)
  if (body) lines.push(<Line key="b" k="身心" onClick={() => go('wellness')}>{body}</Line>)
  if (!lines.length) return null
  return <Section title="TODAY · 今天">{lines}</Section>
}

export function NextDays({ data, go }: { data: CalData; go: Go }) {
  const days = orNull(() => nextDays(data, data.today))
  if (!days?.length) return null
  return (
    <Section title="接下来 7 天" right={<button className="tracking-normal text-lav-deep" onClick={() => go('calendar')}>日历 ›</button>}>
      {days.map((d) => (
        <li key={d.date}>
          <button className="flex w-full gap-3 py-2.5 text-left text-sm" onClick={() => go('calendar', { date: d.date })}>
            <span className="w-14 shrink-0 text-xs leading-5 text-muted">{dateLabel(d.date, data.today)}<br />{monthDay(d.date)}</span>
            <span className="grid min-w-0 flex-1 gap-0.5 leading-5">
              {d.items.map((i) => <span key={i.key} className="truncate">{brief(i)}</span>)}
              {d.more > 0 && <span className={more}>还有 {d.more} 件</span>}
            </span>
          </button>
        </li>
      ))}
    </Section>
  )
}

export function MyGoals({ goals, links, go }: { goals: Goal[]; links: Links; go: Go }) {
  const list = orNull(() => topGoals(goals).map((g) => ({ g, pct: Math.round(progressOf(g, links) * 100) })))
  if (!list?.length) return null
  return (
    <Section title="我的目标" right={<button className="tracking-normal text-lav-deep" onClick={() => go('goals')}>全部 ›</button>}>
      {list.map(({ g, pct }) => (
        <li key={g.id}>
          <button className="flex w-full items-center gap-3 py-3 text-left text-sm" onClick={() => go('goals', { id: g.id })}>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{g.emoji} {g.title}</span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-lav-soft">
                <span className="block h-full rounded-full bg-lav-deep" style={{ width: `${pct}%` }} />
              </span>
            </span>
            <span className="w-10 shrink-0 text-right text-lav-deep tabular-nums">{pct}%</span>
          </button>
        </li>
      ))}
    </Section>
  )
}

export function ThisMonth({ stats, month, go }: { stats: Stat[] | null; month: string; go: Go }) {
  if (!stats?.length) return null
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-xs tracking-[0.25em] text-muted">本月 · {Number(month.slice(5))}月</h2>
      <div className="grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <button key={s.key} className={card + ' px-4 py-3 text-left active:opacity-80'} onClick={() => go(s.page)}>
            <span className="block text-[11px] tracking-wider text-muted">{s.label}</span>
            <span className="mt-0.5 block font-serif text-2xl tabular-nums">{s.value}</span>
            {s.sub && <span className="block text-xs text-muted">{s.sub}</span>}
          </button>
        ))}
      </div>
    </section>
  )
}

export function LookBack({ entries, today, go }: { entries: Entry[]; today: string; go: Go }) {
  const list = orNull(() => lookBack(entries, today))
  if (!list?.length) return null
  return (
    <Section title="那年今天">
      {list.map(({ entry, year, title }) => <Line key={entry.id} k={year} onClick={() => go('journal', { id: entry.id })}>{title}</Line>)}
    </Section>
  )
}
