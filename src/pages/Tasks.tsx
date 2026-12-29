import { useState } from 'react'
import { addDays, dateLabel, fromISO, weekday } from '../lib/dates'
import { buckets } from '../lib/tasks'
import { addTask, completeTask, reopenTask, updateTask, useCategories, useGoals, useTasks } from '../store'
import type { Category, Target, Task } from '../types'
import { card, chip, label, Section, Sheet, tabBtn, tabs, useOpenOnce, useToday } from '../ui'
import TaskSheet, { DatePick } from './TaskSheet'

type View = 'today' | 'upcoming' | 'inbox' | 'someday' | 'finished'
const TABS: [View, string][] = [['today', '今天'], ['upcoming', '即将到来'], ['inbox', '收件箱'], ['someday', '以后再说']]
const TITLES: Record<View, string> = { today: '今天', upcoming: '即将到来', inbox: '收件箱', someday: '以后再说', finished: '已完成' }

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

type RowProps = { t: Task; today: string; cats: Category[]; goalIds: Set<string>; nextOf: (t: Task) => Task | undefined; showDate?: boolean; onOpen: (t: Task) => void; onMove?: (t: Task) => void }

function Row({ t, today, cats, goalIds, nextOf, showDate, onOpen, onMove }: RowProps) {
  const closed = t.status !== 'open'
  const cat = cats.find((c) => c.name === t.category)
  const inGoal = !!t.goalId && goalIds.has(t.goalId) // 回收站里的目标读不到，不算
  return (
    <li className="flex items-center gap-3 py-3">
      <button
        aria-label={closed ? '标为未完成' : '完成'}
        onClick={() => (closed ? reopenTask(t, nextOf(t)) : completeTask(t))}
        className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs ${closed ? 'border-lav-edge bg-lav text-on-lav' : 'border-lav-edge'}`}
      >
        {closed && '✓'}
      </button>
      <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(t)}>
        <span className={`block break-words ${closed ? 'text-muted line-through' : ''}`}>{t.title}</span>
        {(cat || t.repeat !== 'none' || t.notes || t.status === 'cancelled' || inGoal) && (
          <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            {t.status === 'cancelled' && <span>已取消</span>}
            {cat && (
              <span className="flex items-center gap-1">
                <span className="inline-block size-2 rounded-full" style={{ background: cat.color }} />
                {cat.name}
              </span>
            )}
            {inGoal && <span aria-label="属于目标">🎯</span>}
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

export default function Tasks({ target }: { target?: Target | null }) {
  const tasks = useTasks()
  const cats = useCategories()
  const goals = useGoals()
  const today = useToday()
  const [view, setView] = useState<View>('today')
  const [editing, setEditing] = useState<Task | null>(null)
  const [moving, setMoving] = useState<Task | null>(null)
  useOpenOnce(target?.id ? tasks?.find((t) => t.id === target.id) : null, setEditing)

  if (!tasks) return <p className="pt-24 text-center text-muted">载入中…</p>
  const b = buckets(tasks, today)
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const rowProps = { today, cats, goalIds: new Set((goals ?? []).map((g) => g.id)), nextOf: (t: Task) => (t.nextId ? byId.get(t.nextId) : undefined), onOpen: setEditing }
  const counts: Partial<Record<View, number>> = { today: b.overdue.length + b.today.length, upcoming: b.upcoming.length, inbox: b.inbox.length, someday: b.someday.length }

  function quickAdd(title: string) {
    const where = view === 'today' ? { date: today } : view === 'upcoming' ? { date: addDays(today, 1) } : view === 'someday' ? { someday: true } : {}
    addTask({ title, ...where })
  }

  function move(p: Partial<Task>) {
    updateTask(moving!, p)
    setMoving(null)
  }

  const empty = (text: string) => <p className="mt-10 text-center font-title text-xl text-muted">{text}</p>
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
        <h1 className="mt-1 font-title text-5xl">{TITLES[view]}</h1>
      </header>

      {view === 'finished' ? (
        <button className="mt-5 text-sm text-muted" onClick={() => setView('today')}>← 返回今天</button>
      ) : (
        <>
          <nav className={tabs + ' mt-6 mb-2'}>
            {TABS.map(([v, name]) => (
              <button key={v} className={tabBtn(view === v)} onClick={() => setView(v)}>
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
