import { useEffect, useState } from 'react'
import { daysBetween } from '../lib/dates'
import { formatMoney, saved, savingProgress } from '../lib/finance'
import { actionsFor, dueOf, filterGoals, goalLog, habitRateFor, LINK_BY, linkCandidates, linkedTo, logNewestFirst, milestoneList, nextMilestone, periodLabel, progressOf, progressText, suggestsFinish, type GoalFilter, type Links } from '../lib/goals'
import { DELETE } from '../lib/sync'
import { completeTask, deleteGoal, newId, reopenTask, saveSavingGoal, updateGoal, updateHabit, updateTask, useGoals, useHabitLogs, useHabits, useSavingGoals, useTasks } from '../store'
import type { Goal, LinkBy, Target } from '../types'
import { btn, card, chip, chipRow, input, label, Sheet, submitsOnEnter, useToday } from '../ui'
import GoalSheet, { blankGoal } from './GoalSheet'
import { fullDate } from './Journal'

const FILTERS: [GoalFilter, string][] = [['open', '进行中'], ['life', '人生'], ['year', '年度'], ['month', '月度'], ['done', '已完成']]
const shortDate = (s: string) => `${Number(s.slice(5, 7))}月${Number(s.slice(8))}日`
const pct = (g: Goal, links: Links) => Math.round(progressOf(g, links) * 100)

const tag = (text: string) => <span className="rounded-full bg-lav-soft px-2 py-0.5 text-[11px] text-lav-deep">{text}</span>

function Bar({ g, links }: { g: Goal; links: Links }) {
  return (
    <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-lav-soft">
      <span className={`block h-full rounded-full ${g.status === 'paused' ? 'bg-lav-edge' : 'bg-lav-deep'}`} style={{ width: `${pct(g, links)}%` }} />
    </span>
  )
}

// 截止日的说法：不用红色，过了也只是平铺直叙
function dueText(g: Goal, today: string) {
  if (g.status === 'done') return '已完成'
  if (g.status === 'cancelled') return '已取消'
  const due = dueOf(g)
  if (!due) return '没有截止日'
  const d = daysBetween(today, due)
  return `截止 ${fullDate(due)}${d === 0 ? ' · 今天' : d > 0 && d <= 60 ? ` · 还有 ${d} 天` : d < 0 ? ' · 已过截止日' : ''}`
}

function GoalCard({ g, today, links, onOpen }: { g: Goal; today: string; links: Links; onOpen: () => void }) {
  const next = nextMilestone(g)
  const sub = next ? `下一步：${next.text}` : progressText(g, links)
  return (
    <button className={card + ` mt-3 block w-full px-4 py-3.5 text-left ${g.status === 'paused' ? '*:opacity-60' : ''}`} onClick={onOpen}>
      <span className="flex items-center gap-3">
        <span className="w-7 shrink-0 text-center text-xl">{g.emoji}</span>
        <span className="min-w-0 flex-1 break-words font-semibold">{g.title}</span>
        <span className="shrink-0 text-sm text-lav-deep tabular-nums">{pct(g, links)}%</span>
      </span>
      <span className="mt-1.5 ml-10 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {tag(periodLabel(g))}
        {g.status === 'paused' && '暂停 · '}
        {dueText(g, today)}
      </span>
      <span className="ml-10 block">
        <Bar g={g} links={links} />
      </span>
      {sub && <span className="mt-2 ml-10 line-clamp-2 break-words text-xs text-muted">{sub}</span>}
    </button>
  )
}

// 详情：进度、里程碑、状态、记录；设定按「编辑」改
function GoalView({ g, goals, today, links, onEdit, onClose }: { g: Goal; goals: Goal[]; today: string; links: Links; onEdit: () => void; onClose: () => void }) {
  const p = g.progress
  const [linking, setLinking] = useState<LinkBy | null>(null)
  const x = linkedTo(g, links)
  const byName = (by: LinkBy) => LINK_BY.find(([b]) => b === by)![1]
  const [manual, setManual] = useState(p.type === 'manual' ? p.pct : 0)
  const [current, setCurrent] = useState(p.type === 'number' ? String(p.current) : '')
  const [newMs, setNewMs] = useState('')
  const [allLog, setAllLog] = useState(false)
  // 另一台设备改了进度：滑杆和数字跟着更新（只看进度的值，打勾里程碑不会打断正在拉的滑杆）
  const livePct = p.type === 'manual' ? p.pct : null
  const liveCurrent = p.type === 'number' ? p.current : null
  useEffect(() => {
    if (livePct !== null) setManual(livePct)
  }, [livePct])
  useEffect(() => {
    if (liveCurrent !== null) setCurrent(String(liveCurrent))
  }, [liveCurrent])
  const ms = milestoneList(g)
  const log = (kind: Parameters<typeof goalLog>[0], note: string, extra: { value?: number; status?: Goal['status'] } = {}) => goalLog(kind, today, newId(), { ...extra, note })
  const curNum = current.trim() !== '' && Number.isFinite(Number(current)) ? Number(current) : null

  function saveManual() {
    if (p.type !== 'manual' || manual === p.pct) return
    updateGoal(g, [{ path: ['progress', 'pct'], value: manual }], log('progress', `进度 ${manual}%`, { value: manual }))
  }
  function saveNumber() {
    if (p.type !== 'number' || curNum === null || curNum === p.current) return
    updateGoal(g, [{ path: ['progress', 'current'], value: curNum }], log('progress', `更新到 ${curNum}${p.unit ? ' ' + p.unit : ''}`, { value: curNum }))
  }
  // 里程碑一个一个写（按 id），两台设备同时打勾不同的都会留下
  function toggle(id: string) {
    const m = g.milestones[id]
    updateGoal(g, [{ path: ['milestones', id], value: { ...m, done: !m.done, doneAt: m.done ? null : today } }], m.done ? undefined : log('milestone', `完成里程碑「${m.text}」`))
  }
  function addMs() {
    if (!newMs.trim()) return
    updateGoal(g, [{ path: ['milestones', newId()], value: { text: newMs.trim(), done: false, doneAt: null, order: Date.now() } }])
    setNewMs('')
  }
  function removeMs(id: string) {
    if (confirm('删除这个里程碑？（不会进回收站）')) updateGoal(g, [{ path: ['milestones', id], value: DELETE }])
  }

  return (
    <Sheet onClose={onClose}>
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {tag(periodLabel(g))}
        {dueText(g, today)}
      </p>
      <h2 className="mt-2 font-title text-3xl break-words">
        {g.emoji} {g.title}
      </h2>
      {g.note && <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">{g.note}</p>}

      <div className="mt-4 flex items-baseline gap-2">
        <span className="font-title text-4xl tabular-nums">{pct(g, links)}%</span>
        <span className="min-w-0 text-sm text-muted">
          {p.type === 'manual' ? '手动' : p.type === 'number' ? progressText(g) : p.type === 'linked' ? `按${byName(p.by)} · ${progressText(g, links)}` : `按里程碑 · ${progressText(g)}`}
        </span>
      </div>
      <Bar g={g} links={links} />
      {/* 完成东西不会自动把目标改成完成，进度满了才提一下（按习惯算的不提） */}
      {suggestsFinish(g, links) && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-lav-soft px-4 py-2.5 text-sm text-lav-deep">
          <span className="flex-1">进度满了，要标为完成吗？</span>
          <button className="font-semibold" onClick={() => updateGoal(g, [{ path: ['status'], value: 'done' }], log('status', '完成 🎉', { status: 'done' }))}>标为完成</button>
        </div>
      )}

      {p.type === 'manual' && (
        <div className="mt-3 flex items-center gap-3">
          <input type="range" min={0} max={100} step={5} value={manual} onChange={(e) => setManual(Number(e.target.value))} className="flex-1 accent-lav-deep" aria-label="进度" />
          <button className={chip(false)} disabled={manual === p.pct} onClick={saveManual}>记下 {manual}%</button>
        </div>
      )}
      {p.type === 'number' && (
        <div className="mt-3 flex items-center gap-2">
          <input className={input} inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} aria-label="现在" />
          <span className="shrink-0 text-sm text-muted">{p.unit}</span>
          <button className={chip(false)} disabled={curNum === null || curNum === p.current} onClick={saveNumber}>更新</button>
        </div>
      )}

      <p className={label + ' mt-6'}>里程碑</p>
      <ul className="mt-1">
        {ms.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-1.5 text-sm">
            <button aria-label={m.done ? '标为没完成' : '完成'} onClick={() => toggle(m.id)} className={`grid size-6 shrink-0 place-items-center rounded-full border-2 border-lav-edge text-xs text-on-lav ${m.done ? 'bg-lav' : ''}`}>
              {m.done && '✓'}
            </button>
            <span className={`min-w-0 flex-1 break-words ${m.done ? 'text-muted line-through' : ''}`}>{m.text}</span>
            {m.doneAt && <span className="shrink-0 text-xs text-muted">{shortDate(m.doneAt)}</span>}
            <button aria-label="删除里程碑" className="shrink-0 px-1 text-muted" onClick={() => removeMs(m.id)}>×</button>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex gap-2">
        <input className={input} value={newMs} onChange={(e) => setNewMs(e.target.value)} onKeyDown={(e) => submitsOnEnter(e) && addMs()} placeholder="加一个里程碑" />
        <button className={chip(false)} disabled={!newMs.trim()} onClick={addMs}>加</button>
      </div>

      <p className={label + ' mt-6'}>关联</p>
      <ul className="mt-1 text-sm">
        {x.tasks.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-1.5">
            <button aria-label={t.status === 'done' ? '标为没完成' : '完成'} onClick={() => (t.status === 'done' ? reopenTask(t, links.tasks.find((x) => x.id === t.nextId)) : completeTask(t))} className={`grid size-6 shrink-0 place-items-center rounded-full border-2 border-lav-edge text-xs text-on-lav ${t.status === 'done' ? 'bg-lav' : ''}`}>
              {t.status === 'done' && '✓'}
            </button>
            <span className={`min-w-0 flex-1 break-words ${t.status === 'done' ? 'text-muted line-through' : ''}`}>{t.title}</span>
            <button className="shrink-0 text-xs text-muted" onClick={() => updateTask(t, { goalId: null })}>解除</button>
          </li>
        ))}
        {x.habits.map((h) => {
          const r = habitRateFor(g, h, links)
          return (
            <li key={h.id} className="flex items-center gap-3 py-1.5">
              <span className="w-6 shrink-0 text-center">{h.emoji}</span>
              <span className="min-w-0 flex-1 break-words">{h.name}</span>
              <span className="shrink-0 text-xs text-muted tabular-nums">{r === null ? '还没有记录' : `完成率 ${Math.round(r * 100)}%`}</span>
              <button className="shrink-0 text-xs text-muted" onClick={() => updateHabit(h.id, { goalId: null })}>解除</button>
            </li>
          )
        })}
        {x.savings.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-1.5">
            <span className="w-6 shrink-0 text-center">{s.emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words">{s.name}</span>
              <span className="block text-xs text-muted tabular-nums">{formatMoney(saved(s))} / {formatMoney(s.target)}</span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-lav-soft">
                <span className="block h-full rounded-full bg-lav-deep" style={{ width: `${Math.round(savingProgress(s) * 100)}%` }} />
              </span>
            </span>
            <button className="shrink-0 text-xs text-muted" onClick={() => saveSavingGoal({ ...s, goalId: null }, s)}>解除</button>
          </li>
        ))}
      </ul>
      {!x.tasks.length && !x.habits.length && !x.savings.length && <p className="mt-1 text-sm text-muted">还没有关联任务、习惯或存钱目标</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {LINK_BY.map(([by, name]) => (
          <button key={by} className={chip(false) + ' px-3! py-1! text-xs'} onClick={() => setLinking(by)}>＋ 关联{name}</button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {actionsFor(g.status).map(([text, status, note]) => (
          <button key={status} className={status === 'done' ? btn + ' px-4! py-1.5! text-sm' : 'rounded-full border border-line px-4 py-1.5 text-sm'} onClick={() => updateGoal(g, [{ path: ['status'], value: status }], log('status', note, { status }))}>
            {text}
          </button>
        ))}
      </div>

      {g.log.length > 0 && (
        <>
          <p className={label + ' mt-6'}>记录</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {logNewestFirst(g).slice(0, allLog ? undefined : 20).map((l) => (
              <li key={l.id} className="flex gap-3">
                <span className="w-16 shrink-0 text-muted tabular-nums">{shortDate(l.date)}</span>
                <span className="min-w-0 break-words">{l.note}</span>
              </li>
            ))}
          </ul>
          {!allLog && g.log.length > 20 && (
            <button className="mt-2 text-sm text-muted" onClick={() => setAllLog(true)}>显示全部 {g.log.length} 条</button>
          )}
        </>
      )}

      <div className="mt-6 flex items-center gap-4">
        <button className="text-sm text-muted" onClick={() => { if (confirm('删除这个目标？30 天内可以在首页「回收站」还原。')) { deleteGoal(g.id); onClose() } }}>删除</button>
        <button className={btn + ' flex-1'} onClick={onEdit}>编辑</button>
      </div>
      {linking && <LinkSheet g={g} by={linking} goals={goals} links={links} onClose={() => setLinking(null)} />}
    </Sheet>
  )
}

// 关联已有的任务（还没完成的）、习惯、存钱目标：点一下关联，再点一下解除；属于别的目标的会改成属于这个（一个只能属于一个目标）
function LinkSheet({ g, by, goals, links, onClose }: { g: Goal; by: LinkBy; goals: Goal[]; links: Links; onClose: () => void }) {
  const other = (id: string | null | undefined) => (id && id !== g.id ? goals.find((x) => x.id === id) : undefined)
  const c = linkCandidates(g, links)
  const rows: { id: string; icon: string; name: string; goalId: string | null | undefined; toggle: (to: string | null) => void }[] =
    by === 'tasks'
      ? c.tasks.map((t) => ({ id: t.id, icon: t.status === 'done' ? '✓' : '○', name: t.title, goalId: t.goalId, toggle: (to) => updateTask(t, { goalId: to }) }))
      : by === 'habits'
        ? c.habits.map((h) => ({ id: h.id, icon: h.emoji, name: h.name, goalId: h.goalId, toggle: (to) => updateHabit(h.id, { goalId: to }) }))
        : c.savings.map((s) => ({ id: s.id, icon: s.emoji, name: s.name, goalId: s.goalId, toggle: (to) => saveSavingGoal({ ...s, goalId: to }, s) }))
  const name = LINK_BY.find(([b]) => b === by)![1]
  return (
    <Sheet title={`关联${name}`} onClose={onClose}>
      {by === 'tasks' && <p className="-mt-2 mb-3 text-xs text-muted">重复的事（例如每周跑步）建议做成习惯来关联。</p>}
      {rows.length ? (
        <ul className={card + ' divide-y divide-line px-4'}>
          {rows.map((r) => {
            const on = r.goalId === g.id
            const elsewhere = other(r.goalId)
            return (
              <li key={r.id}>
                <button className="flex w-full items-center gap-3 py-3 text-left text-sm" onClick={() => r.toggle(on ? null : g.id)}>
                  <span className="w-6 shrink-0 text-center">{r.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{r.name}</span>
                    {elsewhere && <span className="block text-xs text-muted">现在属于「{elsewhere.title}」，点了会改到这个目标</span>}
                  </span>
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 border-lav-edge text-xs text-on-lav ${on ? 'bg-lav' : ''}`}>{on && '✓'}</span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="mt-6 text-center text-sm text-muted">还没有可以关联的{name}</p>
      )}
      <button className={btn + ' mt-5 w-full'} onClick={onClose}>完成</button>
    </Sheet>
  )
}

export default function Goals({ target }: { target?: Target | null }) {
  const goals = useGoals()
  const today = useToday()
  const tasks = useTasks()
  const habits = useHabits()
  const logs = useHabitLogs()
  const savings = useSavingGoals()
  const links: Links = { tasks: tasks ?? [], habits: habits ?? [], logs: logs ?? {}, savings: savings ?? [], today }
  const [filter, setFilter] = useState<GoalFilter>('open')
  const [viewing, setViewing] = useState<string | null>(target?.id ?? null)
  const [editing, setEditing] = useState<Goal | null>(null)

  if (!goals) return <p className="pt-24 text-center text-muted">载入中…</p>
  const list = filterGoals(goals, filter)
  const viewed = goals.find((g) => g.id === viewing)

  return (
    <>
      <header className="flex items-end gap-3 pt-10">
        <div className="min-w-0 flex-1">
          <p className={label}>GOALS</p>
          <h1 className="mt-1 font-title text-5xl">目标</h1>
        </div>
        <button className={btn + ' mb-1.5 px-4! text-sm'} onClick={() => setEditing(blankGoal(today))}>＋ 新目标</button>
      </header>

      <nav className={chipRow + ' mt-1'}>
        {FILTERS.map(([f, name]) => (
          <button key={f} className={chip(filter === f) + ' px-3!'} onClick={() => setFilter(f)}>{name}</button>
        ))}
      </nav>

      {list.length ? (
        list.map((g) => <GoalCard key={g.id} g={g} today={today} links={links} onOpen={() => setViewing(g.id)} />)
      ) : (
        <p className="mt-10 text-center font-title text-xl text-muted">{filter === 'done' ? '完成的目标会放在这里' : '写下一个今年想做到的事'}</p>
      )}

      {viewed && <GoalView key={viewed.id} g={viewed} goals={goals} today={today} links={links} onClose={() => setViewing(null)} onEdit={() => { setEditing(viewed); setViewing(null) }} />}
      {editing && <GoalSheet key={editing.id || 'new'} goal={editing} today={today} links={links} onClose={() => setEditing(null)} />}
    </>
  )
}
