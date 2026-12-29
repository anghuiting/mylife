import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { formatMoney } from '../lib/finance'
import { MOODS } from '../lib/journal'
import { hasNext, isEmpty, periodLabel, QUESTIONS, review, reviewBody, reviewDate, reviewEntry, reviewTitle, shiftPeriod, startPeriod, type Kind, type Period } from '../lib/review'
import { orNull } from '../lib/text'
import { timeline } from '../lib/timeline'
import { formatDuration } from '../lib/wellness'
import { useCollections, useEntries, useEvents, useFinanceSettings, useGoals, useHabitLogs, useHabits, useItems, useRecipes, useSavingGoals, useTasks, useTxs, useWellDays } from '../store'
import type { Entry, Module, Target } from '../types'
import { btn, card, label, tabBtn, tabs, useToday } from '../ui'
import EntrySheet, { blankEntry } from './EntrySheet'

// 每周 / 每月 / 每年回顾：规则在 lib/review；每个数字都点得进去
const KINDS: [Kind, string][] = [['week', '周'], ['month', '月'], ['year', '年']]
const WEEK = ['一', '二', '三', '四', '五', '六', '日']

// 跳去模块再按返回：回到同一段、任务清单照样展开、卷到原来的地方（记在页面外，和搜索一样）
let lastReview: { period: Period; tasksOpen: boolean; y: number } | null = null

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pt-4">
      <p className="pb-1 text-xs tracking-[0.15em] text-muted">{title}</p>
      {children}
    </div>
  )
}

// 一行：左边内容，右边小字；点得进去的有 ›
function Row({ onClick, right, children }: { onClick?: () => void; right?: ReactNode; children: ReactNode }) {
  return (
    <button className="flex w-full items-center gap-3 py-1.5 text-left text-sm active:opacity-60 disabled:active:opacity-100" disabled={!onClick} onClick={onClick}>
      <span className="min-w-0 flex-1 break-words">{children}</span>
      {right !== undefined && <span className="shrink-0 text-muted tabular-nums">{right}</span>}
      {onClick && <span className="shrink-0 text-muted">›</span>}
    </button>
  )
}

export default function Review({ target, onJump }: { target: Target | null; onJump: (m: Module, t: Target) => void }) {
  const today = useToday()
  // 从首页进来：看那一种的默认一段；从模块返回（target 是 {}）：回到原来那一段
  const [back] = useState(() => (target && !target.period ? lastReview : null))
  const [p, setP] = useState<Period>(() => back?.period ?? startPeriod(target?.period ?? 'week', today))
  const [tasksOpen, setTasksOpen] = useState(back?.tasksOpen ?? false)
  const choose = (x: Period) => {
    setP(x)
    setTasksOpen(false)
  }
  const go = (m: Module, t: Target) => {
    lastReview = { period: p, tasksOpen, y: scrollY }
    onJump(m, t)
  }
  const [writing, setWriting] = useState<Entry | null>(null)

  const tasks = useTasks()
  const habits = useHabits()
  const logs = useHabitLogs()
  const txs = useTxs()
  const finance = useFinanceSettings()
  const entries = useEntries()
  const days = useWellDays()
  const goals = useGoals()
  const collections = useCollections()
  const items = useItems()
  const events = useEvents()
  const recipes = useRecipes()
  const savings = useSavingGoals()

  const highlights = useMemo(
    () => (entries && goals && collections && items && events && recipes && savings ? orNull(() => timeline({ entries, goals, folders: collections.folders, items, events, recipes, savings }, today)) : null),
    [entries, goals, collections, items, events, recipes, savings, today],
  )
  const r = useMemo(
    () => (tasks && habits && logs && txs && finance && entries && days && highlights ? orNull(() => review(p, { tasks, habits, logs, txs, finance, entries, days, highlights }, today)) : null),
    [p, tasks, habits, logs, txs, finance, entries, days, highlights, today],
  )
  // 回来时资料读到了再卷回原来的地方（只卷一次）
  const scrolled = useRef(false)
  useEffect(() => {
    if (!r || scrolled.current) return
    scrolled.current = true
    if (back?.y) scrollTo(0, back.y)
  }, [r, back])
  const mine = entries ? reviewEntry(entries, p) : null
  const month = reviewDate(p, today).slice(0, 7) // 点花费去记账：停在这一段最后一个月（还没过完就是这个月）
  const catEmoji = (name: string) => finance?.expenseCats.find((c) => c.name === name)?.emoji ?? '📦'
  const current = !hasNext(p, today)
  const write = () => setWriting(mine ?? { ...blankEntry(reviewDate(p, today)), type: 'reflection', title: reviewTitle(p, today), body: reviewBody(), review: p.key })

  return (
    <>
      <header className="pt-10">
        <p className={label}>REVIEW</p>
        <h1 className="mt-1 font-title text-5xl">回顾</h1>
      </header>

      <nav className={tabs + ' mt-6 mb-2'}>
        {KINDS.map(([k, name]) => <button key={k} className={tabBtn(p.kind === k)} onClick={() => choose(startPeriod(k, today))}>{name}</button>)}
      </nav>

      <div className="mt-2 flex items-center justify-between gap-3 px-1">
        <button aria-label="上一段" className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-lg text-lav-deep shadow-soft active:opacity-70" onClick={() => choose(shiftPeriod(p, -1))}>‹</button>
        <span className="min-w-0 text-center">{periodLabel(p, today)}{current && <span className="text-sm text-muted"> · 进行中</span>}</span>
        <button aria-label="下一段" className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-lg text-lav-deep shadow-soft active:opacity-70 disabled:opacity-30" disabled={current} onClick={() => choose(shiftPeriod(p, 1))}>›</button>
      </div>

      <div className={card + ' mt-4 px-5 pt-1 pb-4'}>
        {!r ? (
          <p className="py-8 text-center text-sm text-muted">载入中…</p>
        ) : isEmpty(r) ? (
          <p className="py-8 text-center text-sm text-muted">这段时间没有记录</p>
        ) : (
          <>
            {(r.tasks.length > 0 || r.spend > 0) && (
              // 金额很大、屏幕很窄时放不下两个：支出换到下一行
              <div className="flex flex-wrap gap-x-6 gap-y-3 pt-4 [&>*]:flex-auto">
                {r.tasks.length > 0 && (
                  <button className="text-left active:opacity-60" aria-expanded={tasksOpen} onClick={() => setTasksOpen(!tasksOpen)}>
                    <span className="block font-title text-3xl tabular-nums">{r.tasks.length} 件</span>
                    <span className="text-xs text-muted">完成任务 {tasksOpen ? '⌃' : '›'}</span>
                  </button>
                )}
                {r.spend > 0 && (
                  <button className="text-left active:opacity-60" onClick={() => go('finance', { month })}>
                    <span className={`block font-title whitespace-nowrap tabular-nums ${formatMoney(r.spend).length > 11 ? 'text-2xl' : 'text-3xl'}`}>{formatMoney(r.spend)}</span>
                    <span className="text-xs text-muted">支出 ›</span>
                  </button>
                )}
              </div>
            )}
            {tasksOpen && (
              <ul className="mt-2 rounded-2xl bg-cream/70 px-3 py-1">
                {r.tasks.map((t) => <li key={t.id}><Row onClick={() => go('tasks', { id: t.id })}>✓ {t.title}</Row></li>)}
              </ul>
            )}

            {r.habits.length > 0 && (
              <Block title="习惯">
                {r.habits.map(({ habit, text, done, weekly }) => (
                  <Row key={habit.id} right={text + (done && weekly ? ' ✓' : '')} onClick={() => go('habits', { id: habit.id })}>{habit.emoji} {habit.name}</Row>
                ))}
              </Block>
            )}

            {r.top.length > 0 && (
              <Block title="花最多">
                {r.top.map((c) => <Row key={c.category} right={formatMoney(c.spent)} onClick={() => go('finance', { month })}>{catEmoji(c.category)} {c.category}</Row>)}
                {r.budgetPct !== null && <p className="py-1 text-xs text-muted">预算用了 {r.budgetPct}%</p>}
              </Block>
            )}

            {(r.journal.count > 0 || r.journal.moods.length > 0) && (
              <Block title={r.journal.count ? `心情 · 写了 ${r.journal.count} 篇日记` : '心情'}>
                {r.journal.week ? (
                  <button className="grid w-full grid-cols-7 py-1 active:opacity-60" onClick={() => go('journal', {})}>
                    {r.journal.week.map((m, i) => (
                      <span key={i} className="flex flex-col items-center gap-0.5">
                        <span className="grid h-7 place-items-center text-lg">{m ? MOODS[m - 1].emoji : <span className="text-sm text-muted/40">·</span>}</span>
                        <span className="text-[10px] text-muted">{WEEK[i]}</span>
                      </span>
                    ))}
                  </button>
                ) : (
                  <button className="flex w-full flex-wrap gap-x-4 gap-y-1 py-1.5 text-left text-sm active:opacity-60" onClick={() => go('journal', {})}>
                    {r.journal.moods.map(({ mood, days }) => <span key={mood} className="whitespace-nowrap">{MOODS[mood - 1].emoji} {days} 天</span>)}
                  </button>
                )}
              </Block>
            )}

            {(r.body.times > 0 || r.body.sleep !== null || r.body.weight) && (
              <Block title="身体">
                {r.body.times > 0 && <Row right={formatDuration(r.body.minutes)} onClick={() => go('wellness', {})}>运动 {r.body.times} 次</Row>}
                {r.body.sleep !== null && <Row right={formatDuration(r.body.sleep)} onClick={() => go('wellness', {})}>平均睡</Row>}
                {r.body.weight && (
                  <Row right={`${r.body.weight.from} → ${r.body.weight.to} kg`} onClick={() => go('wellness', {})}>
                    体重 {r.body.weight.to - r.body.weight.from > 0 ? '+' : ''}{(r.body.weight.to - r.body.weight.from).toFixed(1)} kg
                  </Row>
                )}
              </Block>
            )}

            {r.highlights.length > 0 && (
              <Block title={p.kind === 'week' ? '这周的好事' : p.kind === 'month' ? '这个月的好事' : '这一年的好事'}>
                {r.highlights.map((x) => <Row key={x.key} right={x.sub || undefined} onClick={() => go(x.go.page, x.go.target)}>{x.emoji} {x.title}</Row>)}
              </Block>
            )}
          </>
        )}
      </div>

      <div className={card + ' mt-4 px-5 py-4'}>
        <p className={label}>想一想</p>
        {mine ? (
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap">{mine.body.trim() || mine.title}</p>
        ) : (
          <>
            <ul className="mt-2 space-y-1 text-sm">{QUESTIONS.map((q) => <li key={q}>· {q}</li>)}</ul>
            <p className="mt-2 text-xs text-muted">写了会存成一篇「反思」日记，日记和时间线里都看得到。</p>
          </>
        )}
        <button className={btn + ' mt-4 w-full'} disabled={!entries} onClick={write}>{mine ? '改一改' : '写下来'}</button>
      </div>

      {writing && entries && <EntrySheet entry={writing} entries={entries} today={today} onClose={() => setWriting(null)} />}
    </>
  )
}
