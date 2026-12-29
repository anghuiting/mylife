import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { blankEvent, calendarDays, dayText, dotCount, itemTime, layoutDay, monthDay, monthGrid, repeatText, SOURCES, type CalData, type CalItem, type Source } from '../lib/calendar'
import { addDays, addMonths, minutesOf, nowTime, weekday } from '../lib/dates'
import { completeTask, reopenTask, useBills, useCollections, useEntries, useEvents, useGoals, useHabitLogs, useHabits, useItems, useMeals, useRecipes, useSavingGoals, useTasks, useTxs, useWellDays } from '../store'
import type { CalEvent, Module, Target } from '../types'
import { btn, card, chipRow, label, tabBtn, tabs, useNow, useOpenOnce, useToday } from '../ui'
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

// 关掉了哪些来源，记在这台设备上，只是方便；读不到就全部显示
const HIDDEN_KEY = 'mylife.calendarHidden'
function savedHidden(): Set<Source> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is Source => SOURCES.some(([s]) => s === x)) : [])
  } catch {
    return new Set()
  }
}

const SOURCE_NAME = Object.fromEntries(SOURCES.map(([s, , name]) => [s, name])) as Record<Source, string>

type Open = (i: CalItem) => void
type Days = (from: string, to: string) => Map<string, CalItem[]>
// 每一行需要的：小字怎么写、点了怎么办、任务的圆圈
type RowProps = { sub: (i: CalItem) => string; onOpen: Open; onTick: (i: CalItem) => void }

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

// 一行：时间（事件以外写来源）、emoji（任务是打勾的圆圈）、标题和小字；做完、已记的划掉
// 整行都可以点开；任务的圆圈直接打勾
function ItemRow({ i, sub, onOpen, onTick }: { i: CalItem } & RowProps) {
  const small = sub(i)
  const open = () => onOpen(i)
  return (
    <div className="-mx-2 flex items-stretch gap-3 border-t border-line px-2 transition-opacity first:border-t-0 hover:opacity-70 active:opacity-50">
      <button aria-hidden tabIndex={-1} className={`plain flex w-14 shrink-0 flex-col items-start py-2.5 text-left text-muted tabular-nums ${i.source === 'event' ? 'text-[13px] leading-5' : 'pt-3 text-[11px] leading-4 tracking-wider'}`} onClick={open}>
        {i.source === 'event' ? itemTime(i) : SOURCE_NAME[i.source]}
        {i.from && i.to && <span className="block text-[11px]">{i.to}</span>}
      </button>
      {i.source === 'task' ? (
        <button aria-label={i.done ? '标为没完成' : '完成'} className="plain flex w-6 shrink-0 justify-center pt-2.5" onClick={() => onTick(i)}>
          <span className={`grid size-5 place-items-center rounded-full border-2 border-lav-edge text-[10px] text-on-lav ${i.done ? 'bg-lav' : ''}`}>{i.done && '✓'}</span>
        </button>
      ) : (
        <button aria-hidden tabIndex={-1} className="plain flex w-6 shrink-0 justify-center py-2.5 text-lg leading-5" onClick={open}>{i.emoji}</button>
      )}
      <button className="plain flex min-w-0 flex-1 flex-col items-start py-2.5 text-left leading-5" onClick={open}>
        <span className={`line-clamp-2 w-full break-words ${i.done ? 'text-muted line-through' : ''}`}>{i.title}</span>
        {small && <span className="mt-0.5 block text-xs text-muted">{small}</span>}
      </button>
    </div>
  )
}

function DayList({ items, row }: { items: CalItem[]; row: RowProps }) {
  return (
    <div className={card + ' mt-2 px-4 py-1'}>
      {items.map((i) => <ItemRow key={i.key} i={i} {...row} />)}
    </div>
  )
}

function MonthView({ sel, setSel, today, days, row, onAdd }: { sel: string; setSel: (d: string) => void; today: string; days: Days; row: RowProps; onAdd: (d: string) => void }) {
  const month = sel.slice(0, 7)
  const grid = monthGrid(month)
  const byDay = days(grid[0], grid[41])
  const items = byDay.get(sel) ?? []
  return (
    <>
      <Nav text={`${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`} onPrev={() => setSel(addMonths(sel, -1))} onNext={() => setSel(addMonths(sel, 1))} />
      <div className="mt-3 grid grid-cols-7 text-center">
        {WEEK.map((w) => <span key={w} className="py-1 text-[11px] text-muted">{w}</span>)}
        {grid.map((d) => {
          const n = Math.min(3, dotCount(byDay.get(d) ?? []))
          const ring = d === sel ? 'bg-btn text-on-btn' : d === today ? 'text-lav-deep font-semibold ring-[1.5px] ring-inset ring-lav-deep' : ''
          return (
            <button key={d} aria-label={dayText(d)} aria-pressed={d === sel} className={`flex h-11 flex-col items-center gap-0.5 pt-1 tabular-nums ${d.startsWith(month) ? '' : 'opacity-35'}`} onClick={() => setSel(d)}>
              <span className={`grid size-7 place-items-center rounded-full text-sm ${ring}`}>{Number(d.slice(8))}</span>
              <span className="flex h-1.5 gap-0.5">
                {Array.from({ length: n }, (_, k) => <span key={k} className="size-1.5 rounded-full bg-lav-deep" />)}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-2 px-1 text-sm text-muted">
        <span>{dayText(sel)}{sel === today && ' · 今天'}</span>
        <button className="shrink-0 text-lav-deep" onClick={() => onAdd(sel)}>＋ 这天加事件</button>
      </div>
      {items.length ? <DayList items={items} row={row} /> : <p className="mt-6 text-center text-sm text-muted">这天没有安排</p>}
    </>
  )
}

// focus：从别的模块回来时停在那一天（在今天以前就从那天开始列）
function AgendaView({ today, focus, days: daysIn, row }: { today: string; focus: string | null; days: Days; row: RowProps }) {
  const [[from, to], setRange] = useState(() => [focus && focus < today ? focus : today, addDays(focus && focus > today ? focus : today, 59)])
  useLayoutEffect(() => {
    if (focus) document.getElementById(`day-${focus}`)?.scrollIntoView({ block: 'start' })
  }, []) // 只在打开时卷一次
  const byDay = daysIn(from, to)
  const days = [...byDay.keys()]
  // 「周四 · 11月26日」，不是今年的加上年份
  const heading = (d: string) => `${weekday(d)} · ${d.slice(0, 4) !== today.slice(0, 4) ? d.slice(0, 4) + '年' : ''}${monthDay(d)}`
  return (
    <>
      <button className="mt-4 px-1 text-sm text-lav-deep" onClick={() => setRange([addDays(from, -60), to])}>↑ 看以前的</button>
      {days.length ? (
        days.map((d) => (
          <section key={d} id={`day-${d}`} className="mt-4 scroll-mt-4">
            <p className="px-1 text-sm text-muted">{d === today ? <><b className="font-semibold text-ink">今天</b> · {dayText(d)}</> : heading(d)}</p>
            <DayList items={byDay.get(d)!} row={row} />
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

function DayView({ sel, setSel, today, days, row, onAdd }: { sel: string; setSel: (d: string) => void; today: string; days: Days; row: RowProps; onAdd: (d: string, hour: number) => void }) {
  const now = useNow()
  const box = useRef<HTMLDivElement>(null)
  const items = days(sel, sel).get(sel) ?? []
  const allDay = items.filter((i) => i.allDay)
  const placed = layoutDay(items)
  const first = placed.length ? Math.min(...placed.map((p) => p.top)) : Infinity
  // 换日子时先卷到 7:00，或者当天第一件事（比较早的那个）
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = (Math.min(7 * 60, first) * HOUR) / 60
  }, [sel]) // 只在换日子时卷，资料更新时不跳
  const px = (m: number) => (m * HOUR) / 60
  return (
    <>
      <Nav text={`${dayText(sel)}${sel === today ? ' · 今天' : ''}`} onPrev={() => setSel(addDays(sel, -1))} onNext={() => setSel(addDays(sel, 1))} />
      {/* 没有时间的（全天事件和其他模块的）列在时间轴上面 */}
      {allDay.length > 0 && <DayList items={allDay} row={row} />}
      <div ref={box} className="mt-3 max-h-[65dvh] overflow-y-auto pt-2">
        <div className="relative" style={{ height: 24 * HOUR }}>
          {Array.from({ length: 24 }, (_, h) => (
            <button key={h} aria-label={`${h} 点加事件`} className="absolute inset-x-0 text-left" style={{ top: h * HOUR, height: HOUR }} onClick={() => onAdd(sel, h)}>
              {/* 时间字后面不垫底色（在格子布上会是一块方块）：横线从字的右边开始画 */}
              <span className="absolute top-0 right-0 left-12 border-t border-lav-edge/25" />
              <span className="absolute -top-2 left-0 text-[11px] text-muted tabular-nums">{String(h).padStart(2, '0')}:00</span>
            </button>
          ))}
          {placed.map((p) => (
            <button
              key={p.item.key}
              className="absolute overflow-hidden rounded-lg border-l-[3px] border-lav-deep bg-lav-soft px-1.5 py-0.5 text-left text-xs leading-tight"
              style={{ top: px(p.top), height: px(p.height) - 2, left: `calc(3rem + (100% - 3rem) * ${p.col / p.cols})`, width: `calc((100% - 3rem) / ${p.cols} - 3px)` }}
              onClick={() => row.onOpen(p.item)}
            >
              <span className="block truncate">{p.item.emoji} {p.item.title}</span>
              <span className="block truncate text-[11px] text-muted">{p.item.from ?? '00:00'}–{p.item.to ?? '24:00'}</span>
            </button>
          ))}
          {sel === today && (
            <div className="pointer-events-none absolute right-0 left-12 border-t-2 border-lav-deep" style={{ top: px(minutesOf(now)) }}>
              <span className="absolute -top-[5px] -left-1 size-2 rounded-full bg-lav-deep" />
            </div>
          )}
        </div>
      </div>
    </>
  )
}

export default function Calendar({ target, onJump }: { target?: Target | null; onJump: (page: Module, target: Target, sel: string) => void }) {
  const today = useToday()
  const events = useEvents()
  const tasks = useTasks()
  const bills = useBills()
  const txs = useTxs()
  const savings = useSavingGoals()
  const goals = useGoals()
  const entries = useEntries()
  const wellDays = useWellDays()
  const habits = useHabits()
  const logs = useHabitLogs()
  const collections = useCollections()
  const items = useItems()
  const meals = useMeals()
  const recipes = useRecipes()
  const [view, setView] = useState<View>(savedView)
  const [sel, setSel] = useState(target?.date ?? today) // 从别的模块按返回回来时，还是原来那一天
  const [hidden, setHidden] = useState(savedHidden)
  const [editing, setEditing] = useState<{ event: CalEvent; occurrence: string | null } | null>(null)
  // 从搜索或快速添加的「去看看」点进来：打开那个事件（整个系列）
  useOpenOnce(target?.id ? events?.find((e) => e.id === target.id) : null, (event) => setEditing({ event, occurrence: null }))

  function pick(v: View) {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // 存不了就算了，下次用月
    }
  }

  function toggle(s: Source) {
    const next = new Set(hidden)
    if (!next.delete(s)) next.add(s)
    setHidden(next)
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next]))
    } catch {
      // 存不了就算了，下次全部显示
    }
  }

  // 同一份资料、同一段日期只算一次（打开面板、点来源这些不用重算）
  const days = useMemo<Days | null>(() => {
    if (!events) return null
    // 其他模块还没读到就先当没有，事件先显示，读到了再补上
    const data: CalData = {
      today, events, tasks: tasks ?? [], bills: bills ?? [], txs: txs ?? [], savings: savings ?? [], goals: goals ?? [], entries: entries ?? [],
      days: wellDays ?? {}, habits: habits ?? [], logs: logs ?? {}, folders: collections?.folders ?? [], items: items ?? [], meals: meals ?? [], recipes: recipes ?? [],
    }
    const cache = new Map<string, Map<string, CalItem[]>>()
    return (from, to) => {
      const key = from + to
      if (!cache.has(key)) cache.set(key, calendarDays(data, from, to, hidden))
      return cache.get(key)!
    }
  }, [today, events, tasks, bills, txs, savings, goals, entries, wellDays, habits, logs, collections, items, meals, recipes, hidden])

  if (!events || !days) return <p className="pt-24 text-center text-muted">载入中…</p>
  const byId = new Map(events.map((e) => [e.id, e]))
  const taskById = new Map((tasks ?? []).map((t) => [t.id, t]))
  const row: RowProps = {
    // 小字：事件跨日的写第几天、重复的写怎么重复；其他来源用算好的
    sub: (i) => (i.source !== 'event' ? i.sub : i.days > 1 ? `第 ${i.dayN} 天 · 共 ${i.days} 天` : repeatText(byId.get(i.id)!)),
    onOpen: (i) => {
      // 回来时停在点的那一天（日程里点的可能不是选中的那天）
      if (i.go) return onJump(i.go.page, i.go.target, i.date)
      const event = byId.get(i.id)
      if (event) setEditing({ event, occurrence: event.repeat === 'none' ? null : i.occurrence })
    },
    onTick: (i) => {
      const t = taskById.get(i.id)
      if (t) (t.status === 'done' ? reopenTask(t, t.nextId ? taskById.get(t.nextId) : undefined) : completeTask(t))
    },
  }
  const add = (d: string, hour?: number) => setEditing({ event: blankEvent(d, today, nowTime(), hour), occurrence: null })
  const away = view === 'month' ? sel.slice(0, 7) !== today.slice(0, 7) : view === 'day' && sel !== today

  return (
    <>
      <header className="flex items-end gap-3 pt-10">
        <div className="min-w-0 flex-1">
          <p className={label}>CALENDAR</p>
          <h1 className="mt-1 font-title text-5xl">日历</h1>
        </div>
        <button className={btn + ' mb-1.5 px-4! text-sm'} onClick={() => add(sel)}>＋ 事件</button>
      </header>

      <div className="mt-6 mb-2 flex items-center gap-2">
        <nav className={tabs}>
          {VIEWS.map(([v, name]) => <button key={v} className={tabBtn(view === v) + ' px-4!'} onClick={() => pick(v)}>{name}</button>)}
        </nav>
        {away && <button className="ml-auto text-sm text-lav-deep" onClick={() => setSel(today)}>回到今天</button>}
      </div>

      {/* 来源：点一下隐藏（划掉），再点出现 */}
      <div className={chipRow + ' -mt-3'}>
        {SOURCES.map(([s, emoji, name]) => (
          <button
            key={s}
            aria-pressed={!hidden.has(s)}
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${hidden.has(s) ? 'text-muted line-through ring-1 ring-line ring-inset' : 'bg-lav-soft text-lav-deep'}`}
            onClick={() => toggle(s)}
          >
            {emoji} {name}
          </button>
        ))}
      </div>

      {view === 'month' && <MonthView sel={sel} setSel={setSel} today={today} days={days} row={row} onAdd={add} />}
      {/* 过了午夜从新的今天开始列 */}
      {view === 'agenda' && <AgendaView key={today} today={today} focus={target?.date ?? null} days={days} row={row} />}
      {view === 'day' && <DayView sel={sel} setSel={setSel} today={today} days={days} row={row} onAdd={add} />}

      {editing && <EventSheet key={editing.event.id || 'new'} event={editing.event} occurrence={editing.occurrence} onClose={() => setEditing(null)} />}
    </>
  )
}
