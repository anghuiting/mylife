import { useEffect, useRef, useState } from 'react'
import { blankEvent, dayText, itemsByDay, itemTime, layoutDay, monthGrid, repeatText, type CalItem } from '../lib/calendar'
import { addDays, daysInMonth, nowTime, shiftMonth } from '../lib/dates'
import { useEvents } from '../store'
import type { CalEvent } from '../types'
import { btn, card, chip, label, useToday } from '../ui'
import EventSheet from './EventSheet'

type View = 'month' | 'agenda' | 'day'
const VIEWS: [View, string][] = [['month', '月'], ['agenda', '日程'], ['day', '日']]
const WEEK = ['一', '二', '三', '四', '五', '六', '日']
const HOUR = 40 // 日视图每小时几 px

// 记住上次用的视图，只是方便；读不到就用月
const VIEW_KEY = 'mylife.calendarView'
function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return v === 'agenda' || v === 'day' ? v : 'month'
  } catch {
    return 'month'
  }
}

function useNow() {
  const [now, setNow] = useState(nowTime)
  useEffect(() => {
    const id = setInterval(() => setNow(nowTime()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

// 换月时日子不变，遇到小月放在月底
const sameDayIn = (month: string, sel: string) => `${month}-${String(Math.min(Number(sel.slice(8)), daysInMonth(month))).padStart(2, '0')}`

type Open = (i: CalItem) => void

function Nav({ text, onPrev, onNext }: { text: string; onPrev: () => void; onNext: () => void }) {
  const arrow = 'grid size-9 place-items-center rounded-full bg-paper text-muted shadow-soft'
  return (
    <div className="mt-4 flex items-center justify-between">
      <button aria-label="上一个" className={arrow} onClick={onPrev}>‹</button>
      <b className="font-semibold">{text}</b>
      <button aria-label="下一个" className={arrow} onClick={onNext}>›</button>
    </div>
  )
}

// 一行：时间、emoji、标题，小字是重复方式或第几天
function ItemRow({ i, sub, onOpen }: { i: CalItem; sub: string; onOpen: Open }) {
  return (
    <button className="flex w-full items-start gap-3 border-t border-line py-2.5 text-left first:border-t-0" onClick={() => onOpen(i)}>
      <span className="w-14 shrink-0 pt-0.5 text-[13px] leading-5 text-muted tabular-nums">
        {itemTime(i)}
        {i.from && i.to && <span className="block text-[11px]">{i.to}</span>}
      </span>
      <span className="w-6 shrink-0 text-center text-lg leading-6">{i.emoji}</span>
      <span className="min-w-0 flex-1 leading-6">
        <span className="block break-words">{i.title}</span>
        {sub && <span className="block text-xs leading-5 text-muted">{sub}</span>}
      </span>
    </button>
  )
}

function DayList({ items, sub, onOpen }: { items: CalItem[]; sub: (i: CalItem) => string; onOpen: Open }) {
  return (
    <div className={card + ' mt-2 px-4 py-1'}>
      {items.map((i) => <ItemRow key={i.key} i={i} sub={sub(i)} onOpen={onOpen} />)}
    </div>
  )
}

function MonthView({ sel, setSel, today, events, sub, onOpen, onAdd }: { sel: string; setSel: (d: string) => void; today: string; events: CalEvent[]; sub: (i: CalItem) => string; onOpen: Open; onAdd: (d: string) => void }) {
  const month = sel.slice(0, 7)
  const grid = monthGrid(month)
  const byDay = itemsByDay(events, grid[0], grid[41])
  const items = byDay.get(sel) ?? []
  return (
    <>
      <Nav text={`${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`} onPrev={() => setSel(sameDayIn(shiftMonth(month, -1), sel))} onNext={() => setSel(sameDayIn(shiftMonth(month, 1), sel))} />
      <div className="mt-3 grid grid-cols-7 text-center">
        {WEEK.map((w) => <span key={w} className="py-1 text-[11px] text-muted">{w}</span>)}
        {grid.map((d) => {
          const n = Math.min(3, byDay.get(d)?.length ?? 0)
          const ring = d === sel ? 'bg-lav-deep text-white' : d === today ? 'text-lav-deep font-semibold ring-[1.5px] ring-inset ring-lav-deep' : ''
          return (
            <button key={d} aria-label={dayText(d)} aria-pressed={d === sel} className={`flex h-11 flex-col items-center gap-0.5 pt-1 tabular-nums ${d.startsWith(month) ? '' : 'opacity-35'}`} onClick={() => setSel(d)}>
              <span className={`grid size-7 place-items-center rounded-full text-sm ${ring}`}>{Number(d.slice(8))}</span>
              <span className="flex h-1.5 gap-0.5">
                {Array.from({ length: n }, (_, k) => <span key={k} className="size-1.5 rounded-full bg-lav" />)}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-2 px-1 text-sm text-muted">
        <span>{dayText(sel)}{sel === today && ' · 今天'}</span>
        <button className="shrink-0 text-lav-deep" onClick={() => onAdd(sel)}>＋ 这天加事件</button>
      </div>
      {items.length ? <DayList items={items} sub={sub} onOpen={onOpen} /> : <p className="mt-6 text-center text-sm text-muted">这天没有安排</p>}
    </>
  )
}

function AgendaView({ today, events, sub, onOpen }: { today: string; events: CalEvent[]; sub: (i: CalItem) => string; onOpen: Open }) {
  const [[from, to], setRange] = useState(() => [today, addDays(today, 59)])
  const byDay = itemsByDay(events, from, to)
  const days = [...byDay.keys()].sort()
  const heading = (d: string) => `${d.slice(0, 4) !== today.slice(0, 4) ? d.slice(0, 4) + '年' : ''}${dayText(d)}`
  return (
    <>
      <button className="mt-4 px-1 text-sm text-lav-deep" onClick={() => setRange([addDays(from, -60), to])}>↑ 看以前的</button>
      {days.length ? (
        days.map((d) => (
          <section key={d} className="mt-4">
            <p className="px-1 text-sm text-muted">{d === today ? <><b className="font-semibold text-ink">今天</b> · {heading(d)}</> : heading(d)}</p>
            <DayList items={byDay.get(d)!} sub={sub} onOpen={onOpen} />
          </section>
        ))
      ) : (
        <p className="mt-10 text-center text-sm text-muted">这段时间没有安排</p>
      )}
      <div className="mt-5 text-center">
        <button className="rounded-full border border-line px-5 py-2 text-sm text-muted" onClick={() => setRange([from, addDays(to, 60)])}>再往后看</button>
      </div>
    </>
  )
}

function DayView({ sel, setSel, today, events, onOpen, onAdd }: { sel: string; setSel: (d: string) => void; today: string; events: CalEvent[]; onOpen: Open; onAdd: (d: string, hour: number) => void }) {
  const now = useNow()
  const box = useRef<HTMLDivElement>(null)
  const items = itemsByDay(events, sel, sel).get(sel) ?? []
  const allDay = items.filter((i) => i.allDay)
  const placed = layoutDay(items)
  const first = placed.length ? Math.min(...placed.map((p) => p.top)) : Infinity
  // 换日子时先卷到 7:00，或者当天第一件事（比较早的那个）
  useEffect(() => {
    if (box.current) box.current.scrollTop = (Math.min(7 * 60, first) * HOUR) / 60
  }, [sel]) // 只在换日子时卷，资料更新时不跳
  const px = (m: number) => (m * HOUR) / 60
  return (
    <>
      <Nav text={`${dayText(sel)}${sel === today ? ' · 今天' : ''}`} onPrev={() => setSel(addDays(sel, -1))} onNext={() => setSel(addDays(sel, 1))} />
      {allDay.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {allDay.map((i) => (
            <button key={i.key} className="max-w-full truncate rounded-xl bg-lav-soft px-2.5 py-1 text-xs text-lav-deep" onClick={() => onOpen(i)}>
              {i.emoji} {i.title}{i.days > 1 && ` · 第 ${i.dayN} 天`}
            </button>
          ))}
        </div>
      )}
      <div ref={box} className="mt-3 max-h-[65dvh] overflow-y-auto pt-2">
        <div className="relative" style={{ height: 24 * HOUR }}>
          {Array.from({ length: 24 }, (_, h) => (
            <button key={h} aria-label={`${h} 点加事件`} className="absolute inset-x-0 border-t border-line text-left" style={{ top: h * HOUR, height: HOUR }} onClick={() => onAdd(sel, h)}>
              <span className="absolute -top-2 left-0 bg-cream pr-1.5 text-[11px] text-muted tabular-nums">{String(h).padStart(2, '0')}:00</span>
            </button>
          ))}
          {placed.map((p) => (
            <button
              key={p.item.key}
              className="absolute overflow-hidden rounded-lg border-l-[3px] border-lav-deep bg-lav-soft px-1.5 py-0.5 text-left text-xs leading-tight"
              style={{ top: px(p.top), height: px(p.height) - 2, left: `calc(3rem + (100% - 3rem) * ${p.col / p.cols})`, width: `calc((100% - 3rem) / ${p.cols} - 3px)` }}
              onClick={() => onOpen(p.item)}
            >
              <span className="block truncate">{p.item.emoji} {p.item.title}</span>
              <span className="block truncate text-[11px] text-muted">{p.item.from ?? '00:00'}–{p.item.to ?? '24:00'}</span>
            </button>
          ))}
          {sel === today && (
            <div className="pointer-events-none absolute right-0 left-12 border-t-2 border-lav-deep" style={{ top: px(mins(now)) }}>
              <span className="absolute -top-[5px] -left-1 size-2 rounded-full bg-lav-deep" />
            </div>
          )}
        </div>
      </div>
    </>
  )
}

export default function Calendar() {
  const events = useEvents()
  const today = useToday()
  const [view, setView] = useState<View>(savedView)
  const [sel, setSel] = useState(today)
  const [editing, setEditing] = useState<{ event: CalEvent; occurrence: string | null } | null>(null)

  function pick(v: View) {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // 存不了就算了，下次用月
    }
  }

  if (!events) return <p className="pt-24 text-center text-muted">载入中…</p>
  const byId = new Map(events.map((e) => [e.id, e]))
  // 小字：跨日的写第几天，重复的写怎么重复
  const sub = (i: CalItem) => (i.days > 1 ? `第 ${i.dayN} 天 · 共 ${i.days} 天` : repeatText(byId.get(i.id)!))
  const open = (i: CalItem) => {
    const event = byId.get(i.id)
    if (event) setEditing({ event, occurrence: event.repeat === 'none' ? null : i.occurrence })
  }
  const add = (d: string, hour?: number) => setEditing({ event: blankEvent(d, today, nowTime(), hour), occurrence: null })
  const away = view === 'month' ? sel.slice(0, 7) !== today.slice(0, 7) : view === 'day' && sel !== today

  return (
    <>
      <header className="flex items-end gap-3 pt-10">
        <div className="min-w-0 flex-1">
          <p className={label}>CALENDAR</p>
          <h1 className="mt-1 font-serif text-5xl">日历</h1>
        </div>
        <button className={btn + ' mb-1.5 px-4! text-sm'} onClick={() => add(sel)}>＋ 事件</button>
      </header>

      <nav className="mt-5 flex items-center gap-2 py-1">
        {VIEWS.map(([v, name]) => <button key={v} className={chip(view === v) + ' px-3!'} onClick={() => pick(v)}>{name}</button>)}
        {away && <button className="ml-auto text-sm text-lav-deep" onClick={() => setSel(today)}>回到今天</button>}
      </nav>

      {view === 'month' && <MonthView sel={sel} setSel={setSel} today={today} events={events} sub={sub} onOpen={open} onAdd={add} />}
      {view === 'agenda' && <AgendaView today={today} events={events} sub={sub} onOpen={open} />}
      {view === 'day' && <DayView sel={sel} setSel={setSel} today={today} events={events} onOpen={open} onAdd={add} />}

      {editing && <EventSheet key={editing.event.id || 'new'} event={editing.event} occurrence={editing.occurrence} onClose={() => setEditing(null)} />}
    </>
  )
}
