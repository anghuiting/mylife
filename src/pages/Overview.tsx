import type { ReactNode } from 'react'
import type { CalItem } from '../lib/calendar'
import { monthDay } from '../lib/calendar'
import { addDays, weekday } from '../lib/dates'
import { formatMoney } from '../lib/finance'
import { brief, type DayGroup, type Stat, type TodayTask } from '../lib/overview'
import type { Entry, Goal, Module, Page, Target } from '../types'
import { card, heading, label, Section } from '../ui'

// 首页总览的几块：只看不改，每一行都点得进去；没有资料（或还没读到）的那块、那行不出现。
// 数字都在 Home 里算好（读到新资料才重算），这里只负责画
export type Go = (m: Page, target?: Target) => void

const more = 'text-muted'

// 一行：左边小标（同一类的第一行才写），中间内容，小标签（例如「过期」）放在外面，标题太长也看得到
function Line({ k, tag, onClick, children }: { k?: string; tag?: string; onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button className="flex w-full items-center gap-3 py-2.5 text-left text-sm" onClick={onClick}>
        <span className="w-8 shrink-0 text-[11px] tracking-wider text-muted">{k}</span>
        <span className="min-w-0 flex-1 break-words">{children}</span>
        {tag && <span className="shrink-0 rounded-full bg-lav-soft px-1.5 py-px text-[11px] text-lav-deep">{tag}</span>}
        <span className="shrink-0 text-muted">›</span>
      </button>
    </li>
  )
}

export type TodayData = {
  today: string
  tasks: { list: TodayTask[]; more: number } | null
  cal: { items: CalItem[]; more: number } | null
  habits: { done: number; total: number; left: string[] } | null
  meals: string | null
  diet: string | null
  spend: number | null
  body: string | null
}

export function TodayCard({ d, go }: { d: TodayData; go: Go }) {
  const lines: ReactNode[] = []
  d.tasks?.list.forEach(({ task, tag }, n) =>
    lines.push(<Line key={'t' + task.id} k={n ? '' : '任务'} tag={tag} onClick={() => go('tasks', { id: task.id })}>{task.title}</Line>),
  )
  if (d.tasks?.more) lines.push(<Line key="tmore" onClick={() => go('tasks')}><span className={more}>还有 {d.tasks.more} 件</span></Line>)
  d.cal?.items.forEach((i, n) =>
    lines.push(<Line key={i.key} k={n ? '' : '日历'} onClick={() => (i.go ? go(i.go.page, i.go.target) : go('calendar', { date: d.today }))}>{brief(i)}</Line>),
  )
  if (d.cal?.more) lines.push(<Line key="cmore" onClick={() => go('calendar', { date: d.today })}><span className={more}>还有 {d.cal.more} 件</span></Line>)
  if (d.meals) lines.push(<Line key="m" k="餐单" onClick={() => go('recipes', { tab: 'meals' })}>{d.meals}</Line>)
  if (d.habits) {
    const { done, total, left } = d.habits
    lines.push(<Line key="h" k="习惯" onClick={() => go('habits')}>{done}/{total} · {left.length ? <>还没做 <span className="tracking-widest">{left.join('')}</span></> : '都做完了'}</Line>)
  }
  if (d.spend) lines.push(<Line key="s" k="支出" onClick={() => go('finance')}>今天 {formatMoney(d.spend)}</Line>)
  if (d.diet) lines.push(<Line key="d" k="饮食" onClick={() => go('wellness', { tab: 'diet' })}>{d.diet}</Line>)
  if (d.body) lines.push(<Line key="b" k="身心" onClick={() => go('wellness')}>{d.body}</Line>)
  if (!lines.length) return null
  return <Section title="TODAY · 今天">{lines}</Section>
}

export function NextDays({ days, today, go }: { days: DayGroup[] | null; today: string; go: Go }) {
  if (!days?.length) return null
  return (
    <Section title="接下来 7 天" right={<button className="tracking-normal text-lav-deep" onClick={() => go('calendar')}>日历 ›</button>}>
      {days.map((d) => (
        <li key={d.date}>
          <button className="flex w-full gap-3 py-2.5 text-left text-sm" onClick={() => go('calendar', { date: d.date })}>
            <span className="w-14 shrink-0 text-xs leading-5 text-muted">{d.date === addDays(today, 1) ? '明天' : weekday(d.date)}<br />{monthDay(d.date)}</span>
            <span className="grid min-w-0 flex-1 gap-0.5 leading-5">
              {d.items.map((i) => <span key={i.key} className="break-words">{brief(i)}</span>)}
              {d.more > 0 && <span className={more}>还有 {d.more} 件</span>}
            </span>
          </button>
        </li>
      ))}
    </Section>
  )
}

export function MyGoals({ list, go }: { list: { g: Goal; pct: number }[] | null; go: Go }) {
  if (!list?.length) return null
  return (
    <Section title="我的目标" right={<button className="tracking-normal text-lav-deep" onClick={() => go('goals')}>全部 ›</button>}>
      {list.map(({ g, pct }) => (
        <li key={g.id}>
          <button className="flex w-full items-center gap-3 py-3 text-left text-sm" onClick={() => go('goals', { id: g.id })}>
            <span className="min-w-0 flex-1">
              <span className="block break-words">{g.emoji} {g.title}</span>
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
      <h2 className={heading + ' mb-2 px-1'}>本月 · {Number(month.slice(5))}月</h2>
      <div className="grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <button key={s.key} className={card + ' px-4 py-3 text-left active:opacity-80'} onClick={() => go(s.page)}>
            <span className="block text-[11px] tracking-wider text-muted">{s.label}</span>
            <span className="mt-0.5 block font-title text-2xl tabular-nums">{s.value}</span>
            {s.sub && <span className="block text-xs text-muted">{s.sub}</span>}
          </button>
        ))}
      </div>
    </section>
  )
}

export function LookBack({ list, go }: { list: { entry: Entry; year: string; title: string }[] | null; go: Go }) {
  if (!list?.length) return null
  return (
    <Section title="那年今天">
      {list.map(({ entry, year, title }) => <Line key={entry.id} k={year} onClick={() => go('journal', { id: entry.id })}>{title}</Line>)}
    </Section>
  )
}

export type ReviewRow = { period: 'week' | 'month'; emoji: string; title: string; sub: string }

// 回顾：一周、一个月的回顾（哪一段见 lib/review 的 startPeriod），和生活时间线
export function Reviews({ rows, go }: { rows: ReviewRow[] | null; go: Go }) {
  const line = (key: string, emoji: string, title: string, sub: string, onClick: () => void) => (
    <li key={key}>
      <button className="flex w-full items-center gap-3 py-3 text-left active:opacity-70" onClick={onClick}>
        <span className="w-6 shrink-0 text-center text-lg">{emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block">{title}</span>
          <span className="line-clamp-2 break-words text-xs text-muted">{sub}</span>
        </span>
        <span className="shrink-0 text-muted">›</span>
      </button>
    </li>
  )
  return (
    <Section title="回顾">
      {(rows ?? []).map((r) => line(r.period, r.emoji, r.title, r.sub, () => go('review', { period: r.period })))}
      {line('timeline', '🧭', '生活时间线', '日记、完成的目标、看完的书、去过的地方……', () => go('timeline'))}
    </Section>
  )
}
