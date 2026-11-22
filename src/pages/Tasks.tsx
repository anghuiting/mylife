import { useEffect, useState, type ReactNode } from 'react'
import { addDays, dateLabel, fromISO, todayISO, weekday } from '../lib/dates'
import { buckets } from '../lib/tasks'
import { addTask, completeTask, reopenTask, updateTask, useCategories, useTasks } from '../store'
import type { Category, Task } from '../types'
import { card, chip, label, Sheet } from '../ui'
import TaskSheet, { DatePick } from './TaskSheet'

type View = 'today' | 'upcoming' | 'inbox' | 'someday' | 'finished'
const TABS: [View, string][] = [['today', '今天'], ['upcoming', '即将到来'], ['inbox', '收件箱'], ['someday', '以后再说']]
const TITLES: Record<View, string> = { today: '今天', upcoming: '即将到来', inbox: '收件箱', someday: '以后再说', finished: '已完成' }

// App 一直开着过了午夜，回到前台时更新"今天"
function useToday() {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const on = () => setToday(todayISO())
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  return today
}

function QuickAdd({ onAdd }: { onAdd: (title: string) => void }) {
  const [v, setV] = useState('')
  return (
    <form
      className={card + ' mt-5 flex items-center gap-3 px-5 py-3'}
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) onAdd(v.trim())
        setV('')
      }}
    >
      <span className="text-xl leading-none text-lav-deep">+</span>
      <input
        className="flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder="记一件事…"
        enterKeyHint="done"
      />
    </form>
  )
}

type RowProps = { t: Task; today: string; cats: Category[]; showDate?: boolean; onOpen: (t: Task) => void; onMove?: (t: Task) => void }

function Row({ t, today, cats, showDate, onOpen, onMove }: RowProps) {
  const closed = t.status !== 'open'
  const cat = cats.find((c) => c.name === t.category)
  return (
    <li className="flex items-center gap-3 py-3">
      <button
        aria-label={closed ? '标为未完成' : '完成'}
        onClick={() => (closed ? reopenTask(t) : completeTask(t))}
        className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs ${closed ? 'border-lav bg-lav text-white' : 'border-lav'}`}
      >
        {closed && '✓'}
      </button>
      <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(t)}>
        <span className={`block truncate ${closed ? 'text-muted line-through' : ''}`}>{t.title}</span>
        {(cat || t.repeat !== 'none' || t.notes || t.status === 'cancelled') && (
          <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            {t.status === 'cancelled' && <span>已取消</span>}
            {cat && (
              <span className="flex items-center gap-1">
                <span className="inline-block size-2 rounded-full" style={{ background: cat.color }} />
                {cat.name}
              </span>
            )}
            {t.repeat !== 'none' && <span>↻</span>}
            {t.notes && <span>≡</span>}
          </span>
        )}
      </button>
      {t.important && <span className="font-semibold text-lav-deep">!</span>}
      {showDate && t.date && <span className="shrink-0 text-xs text-muted">{dateLabel(t.date, today)}</span>}
      {onMove && (
        <button className="shrink-0 rounded-full bg-lav-soft px-3 py-1 text-xs text-lav-deep" onClick={() => onMove(t)}>
          改期
        </button>
      )}
    </li>
  )
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      {title && <h2 className={label + ' mb-2 px-1'}>{title}</h2>}
      <ul className={card + ' divide-y divide-line px-5'}>{children}</ul>
    </section>
  )
}

export default function Tasks() {
  const tasks = useTasks()
  const cats = useCategories()
  const today = useToday()
  const [view, setView] = useState<View>('today')
  const [editing, setEditing] = useState<Task | null>(null)
  const [moving, setMoving] = useState<Task | null>(null)

  if (!tasks) return <p className="pt-24 text-center text-muted">载入中…</p>
  const b = buckets(tasks, today)
  const rowProps = { today, cats, onOpen: setEditing }
  const counts: Partial<Record<View, number>> = { today: b.overdue.length + b.today.length, upcoming: b.upcoming.length, inbox: b.inbox.length, someday: b.someday.length }

  function quickAdd(title: string) {
    const where = view === 'today' ? { date: today } : view === 'upcoming' ? { date: addDays(today, 1) } : view === 'someday' ? { someday: true } : {}
    addTask({ title, ...where })
  }

  function move(p: Partial<Task>) {
    updateTask(moving!.id, p)
    setMoving(null)
  }

  const empty = (text: string) => <p className="mt-10 text-center font-serif text-xl text-muted">{text}</p>
  const d = fromISO(today)

  // 即将到来：按日期分组
  const groups = new Map<string, Task[]>()
  for (const t of b.upcoming) groups.set(t.date!, [...(groups.get(t.date!) ?? []), t])

  return (
    <>
      <header className="pt-10">
        <p className={label}>
          {view === 'today' ? `TODAY · ${d.getMonth() + 1}月${d.getDate()}日 ${weekday(today)}` : 'TASKS'}
        </p>
        <h1 className="mt-1 font-serif text-5xl">{TITLES[view]}</h1>
      </header>

      {view === 'finished' ? (
        <button className="mt-5 text-sm text-muted" onClick={() => setView('today')}>← 返回今天</button>
      ) : (
        <>
          <nav className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 py-2">
            {TABS.map(([v, name]) => (
              <button key={v} className={chip(view === v)} onClick={() => setView(v)}>
                {name}
                {!!counts[v] && <span className="ml-1.5 opacity-70">{counts[v]}</span>}
              </button>
            ))}
          </nav>
          <QuickAdd onAdd={quickAdd} />
        </>
      )}

      {view === 'today' && (
        <>
          {b.overdue.length > 0 && (
            <Section title={`已过期 · ${b.overdue.length}`}>
              {b.overdue.map((t) => <Row key={t.id} t={t} {...rowProps} showDate onMove={setMoving} />)}
            </Section>
          )}
          {b.today.length + b.doneToday.length > 0 ? (
            <Section title={`今天 · ${b.today.length}`}>
              {b.today.map((t) => <Row key={t.id} t={t} {...rowProps} />)}
              {b.doneToday.map((t) => <Row key={t.id} t={t} {...rowProps} />)}
            </Section>
          ) : (
            !b.overdue.length && empty('今天没有安排，慢慢来')
          )}
          <button className="mt-6 block text-sm text-muted" onClick={() => setView('finished')}>查看已完成 →</button>
        </>
      )}

      {view === 'upcoming' &&
        (groups.size
          ? [...groups].map(([date, list]) => (
              <Section key={date} title={`${dateLabel(date, today)} · ${weekday(date)}`}>
                {list.map((t) => <Row key={t.id} t={t} {...rowProps} />)}
              </Section>
            ))
          : empty('接下来没有安排'))}

      {view === 'inbox' &&
        (b.inbox.length ? <Section>{b.inbox.map((t) => <Row key={t.id} t={t} {...rowProps} />)}</Section> : empty('收件箱是空的'))}

      {view === 'someday' &&
        (b.someday.length ? <Section>{b.someday.map((t) => <Row key={t.id} t={t} {...rowProps} />)}</Section> : empty('没有放到以后的事'))}

      {view === 'finished' &&
        (b.finished.length ? (
          <Section>{b.finished.slice(0, 100).map((t) => <Row key={t.id} t={t} {...rowProps} showDate />)}</Section>
        ) : (
          empty('还没有完成的任务')
        ))}

      {editing && <TaskSheet key={editing.id} task={editing} cats={cats} today={today} onClose={() => setEditing(null)} />}

      {moving && (
        <Sheet title={`改期：${moving.title}`} onClose={() => setMoving(null)}>
          <div className="flex flex-wrap gap-2">
            <button className={chip(false)} onClick={() => move({ date: today })}>改到今天</button>
            <button className={chip(false)} onClick={() => move({ date: addDays(today, 1) })}>明天</button>
            <DatePick value={null} on={false} today={today} onPick={(date) => move({ date })} />
            <button className={chip(false)} onClick={() => move({ date: null, someday: false, repeat: 'none' })}>放回收件箱</button>
            <button className={chip(false)} onClick={() => move({ status: 'cancelled', closedAt: Date.now() })}>取消任务</button>
          </div>
        </Sheet>
      )}
    </>
  )
}
