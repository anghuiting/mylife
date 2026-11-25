import { signOut } from 'firebase/auth'
import { useMemo, useState } from 'react'
import { auth } from '../firebase'
import { homeCollectionText } from '../lib/collections'
import { homeCalendarText } from '../lib/calendar'
import { fromISO, weekday } from '../lib/dates'
import { homeGoalText, progressOf } from '../lib/goals'
import { monthSummary } from '../lib/finance'
import { todayList } from '../lib/habits'
import { MOODS, onThisDay } from '../lib/journal'
import { buckets } from '../lib/tasks'
import { dietToday } from '../lib/diet'
import { homeRecipeText } from '../lib/recipes'
import { bodyToday, habitsToday, mealsToday, lookBack, monthStats, nextDays, todayCalendar, todaySpend, todayTasks, topGoals } from '../lib/overview'
import { hasNext, homeReviewText, periodLabel, review, startPeriod } from '../lib/review'
import { orNull, safely } from '../lib/text'
import { toArchive } from '../lib/archive'
import { shown } from '../lib/trash'
import { dayMood, formatDuration, sleepMinutes } from '../lib/wellness'
import { exportData, exportJournalPhotos, startArchive, useArchiveStarted, useMaintenance, useTrash, useBills, useCollections, useEntries, useEvents, useFinanceSettings, useFoodLog, useGoals, useHabitLogs, useHabits, useHealth, useHomeOrder, useItems, useMeals, useRecipes, useSavingGoals, useTasks, useTxs, useWellDays, useWellnessSettings } from '../store'
import { wideTiles } from '../lib/modules'
import { card, label, useNow, useToday } from '../ui'
import type { Module } from '../types'
import { LookBack, MyGoals, NextDays, Reviews, ThisMonth, TodayCard, type Go, type ReviewRow, type TodayData } from './Overview'
import RestoreSheet from './RestoreSheet'
import SearchSheet, { lastSearch } from './SearchSheet'
import TrashSheet from './TrashSheet'
import { SyncBadge } from './SyncSheet'


const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好'
}

// 首页（总览）：今天 → 模块格子 → 接下来 7 天 → 我的目标 → 本月 → 回顾 → 那年今天；只看不改，每一行都点得进去
export default function Home({ go, email }: { go: Go; email: string }) {
  const today = useToday()
  const now = useNow()
  const tasks = useTasks()
  const habits = useHabits()
  const logs = useHabitLogs()
  const txs = useTxs()
  const entries = useEntries()
  const days = useWellDays()
  const collections = useCollections()
  const items = useItems()
  const goals = useGoals()
  const events = useEvents()
  const recipes = useRecipes()
  const meals = useMeals()
  const foods = useFoodLog()
  const wellness = useWellnessSettings()
  const bills = useBills()
  const savings = useSavingGoals()
  const finance = useFinanceSettings()
  const [exporting, setExporting] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [binOpen, setBinOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const trash = useTrash()
  const order = useHomeOrder()
  const wide = wideTiles(order.length)
  const health = useHealth()
  const binned = trash ? shown(trash.rows).length : null
  // 每天一次：归档完成很久的任务、清掉回收站里满 30 天的（见 store/maintenance）
  useMaintenance()
  // 第一次归档前先问（要有该归档的任务才问）
  const archiveStarted = useArchiveStarted()
  const askArchive = archiveStarted === false && !!tasks && orNull(() => toArchive(tasks, Date.now()).length > 0) === true
  // 搜索：从搜索结果点进模块、再回到首页时，搜索还开着（只重开这一次）
  const [searching, setSearching] = useState(() => {
    const again = lastSearch.reopen
    lastSearch.reopen = false
    return again
  })

  // 总览：每一块只在它要用的资料都读到以后才算（不然会先显示错的数字，例如还没读到打卡就写「0/2」）；
  // 读到新资料或换日子才重算，不会每分钟、每次有一份资料更新就全部重算
  const ahead = useMemo(() => {
    if (!events || !tasks || !bills || !txs || !savings || !goals || !collections || !items) return null
    const d = { today, events, tasks, bills, txs, savings, goals, entries: [], days: {}, habits: [], logs: {}, folders: collections.folders, items, meals: [], recipes: [] }
    return { cal: orNull(() => todayCalendar(d, today)), days: orNull(() => nextDays(d, today)) }
  }, [today, events, tasks, bills, txs, savings, goals, collections, items])
  const todayData = useMemo<TodayData>(() => ({
    today,
    tasks: tasks ? orNull(() => todayTasks(tasks, today)) : null,
    cal: ahead?.cal ?? null,
    habits: habits && logs ? orNull(() => habitsToday(habits, logs, today)) : null,
    meals: meals && recipes ? orNull(() => mealsToday(meals, recipes, today)) : null,
    spend: txs ? orNull(() => todaySpend(txs, today)) : null,
    body: days && entries ? orNull(() => bodyToday(days, entries, today)) : null,
    diet: foods && days && wellness ? orNull(() => dietToday(foods, days, wellness.diet, today)) : null,
  }), [today, tasks, ahead, habits, logs, meals, recipes, txs, days, entries, foods, wellness])
  const goalList = useMemo(() => {
    if (!goals || !tasks || !habits || !logs || !savings) return null
    return orNull(() => topGoals(goals).map((g) => ({ g, pct: Math.round(progressOf(g, { tasks, habits, logs, savings, today }) * 100) })))
  }, [goals, tasks, habits, logs, savings, today])
  const stats = useMemo(
    () => orNull(() => monthStats({ today, budget: finance?.budget.total ?? null, txs, tasks, habits, logs, entries, days })),
    [today, finance, txs, tasks, habits, logs, entries, days],
  )
  const otd = useMemo(() => (entries ? orNull(() => lookBack(entries, today)) : null), [entries, today])
  // 回顾那两行的小字只用任务和支出（不用算习惯那些）
  const reviewRows = useMemo<ReviewRow[] | null>(() => {
    if (!tasks || !txs) return null
    return orNull(() =>
      (['week', 'month'] as const).map((kind) => {
        const p = startPeriod(kind, today)
        const text = homeReviewText(review(p, { tasks, txs, habits: [], logs: {}, finance: null, entries: [], days: {}, highlights: [] }, today))
        return kind === 'week'
          ? { period: kind, emoji: '🗓️', title: '一周回顾', sub: `${periodLabel(p, today)} · ${text}` }
          : { period: kind, emoji: '🌙', title: `${Number(p.from.slice(5, 7))} 月回顾`, sub: (hasNext(p, today) ? '' : '还在进行中 · ') + text }
      }),
    )
  }, [today, tasks, txs])

  // 每一格各自算，某一格的数据坏了只显示「—」，不会让整个首页出错
  const text: Record<Module, string> = {
    goals: safely(() => (goals ? homeGoalText(goals, today) : '…')),
    tasks: safely(() => {
      if (!tasks) return '…'
      const t = buckets(tasks, today)
      return `今天 ${t.today.length} 件${t.overdue.length ? ` · 过期 ${t.overdue.length} 件` : ''}`
    }),
    calendar: safely(() => (events ? homeCalendarText(events, today, now) : '…')),
    habits: safely(() => {
      if (!habits || !logs) return '…'
      const h = todayList(habits, logs, today)
      return h.total ? `今天完成 ${h.done}/${h.total}` : '今天没有要做的'
    }),
    finance: safely(() => txs ? `本月支出 RM ${Math.round(monthSummary(txs, today.slice(0, 7)).spend / 100).toLocaleString('en-US')}` : '…'),
    journal: safely(() => {
      if (!entries) return '…'
      const otd = onThisDay(entries, today).length
      return otd ? `那年今天 ${otd} 篇` : `本月 ${entries.filter((e) => e.date.startsWith(today.slice(0, 7))).length} 篇`
    }),
    wellness: safely(() => {
      if (!days || !entries) return '…'
      const mood = dayMood(today, days, entries)
      const sleep = days[today] ? sleepMinutes(days[today].sleep) : null
      return [mood && `${MOODS[mood - 1].emoji} ${MOODS[mood - 1].name}`, sleep !== null && `睡 ${formatDuration(sleep)}`].filter(Boolean).join(' · ') || '今天还没记'
    }),
    collections: safely(() => collections && items ? homeCollectionText(collections.folders, items) : '…'),
    recipes: safely(() => (recipes ? homeRecipeText(recipes, today) : '…')),
  }
  const d = fromISO(today)

  return (
    <>
      <header className="flex items-start gap-3 pt-10">
        <div className="min-w-0 flex-1">
          <p className={label}>{`${d.getMonth() + 1}月${d.getDate()}日 ${weekday(today)} · ${greeting()}`}</p>
          <h1 className="mt-1 font-title text-5xl">MyLife</h1>
        </div>
        <button aria-label="搜索" className="mt-1 grid size-9 shrink-0 place-items-center rounded-full bg-paper text-sm shadow-soft active:opacity-70" onClick={() => setSearching(true)}>🔍</button>
        <SyncBadge />
      </header>

      {askArchive && (
        <div className={card + ' mt-4 px-5 py-4 text-sm'}>
          <p className="leading-relaxed">App 要把完成超过 30 天的任务收进归档，画面上不会变。先下载一份备份比较安心。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="rounded-full bg-btn px-4 py-2 text-on-btn active:opacity-80 disabled:opacity-50" disabled={starting} onClick={() => { setStarting(true); startArchive(true).finally(() => setStarting(false)) }}>{starting ? '下载中…' : '下载备份并开始'}</button>
            <button className="rounded-full border border-line px-4 py-2 text-muted active:opacity-70 disabled:opacity-50" disabled={starting} onClick={() => { setStarting(true); startArchive(false).finally(() => setStarting(false)) }}>直接开始</button>
          </div>
        </div>
      )}

      <TodayCard d={todayData} go={go} />

      <h2 className={label + ' mt-6 mb-2 px-1'}>模块</h2>
      <div className="grid grid-cols-2 gap-3">
        {order.map((m, i) => (
          // 第一格占整行；剩下的是单数格时最后一格也占整行，不会剩一格落单。缤纷主题每格一个颜色（见 lib/themes）
          <button key={m.id} className={card + ` flex min-h-24 flex-col items-start px-4 py-3 text-left active:opacity-80 ${wide.includes(i) ? 'col-span-2' : ''}`} style={{ background: `var(--color-tile-${i % 5}, var(--color-paper))` }} onClick={() => go(m.id)}>
            <span className="text-xl">{m.emoji}</span>
            <span className="mt-0.5 font-semibold">{m.name}</span>
            <span className="mt-auto pt-1 text-xs text-muted">{text[m.id]}</span>
          </button>
        ))}
      </div>

      <NextDays days={ahead?.days ?? null} today={today} go={go} />
      <MyGoals list={goalList} go={go} />
      <ThisMonth stats={stats} month={today.slice(0, 7)} go={go} />
      <Reviews rows={reviewRows} go={go} />
      <LookBack list={otd} go={go} />

      <div className="mt-10 space-y-3 px-1 text-sm">
        <button className="block text-lav-deep" onClick={exportData}>导出数据（备份成文件）</button>
        <button className="block text-lav-deep disabled:opacity-50" disabled={exporting} onClick={() => { setExporting(true); exportJournalPhotos().finally(() => setExporting(false)) }}>
          {exporting ? '导出中…' : '导出照片（日记和收藏，单独一个文件）'}
        </button>
        <button className="block text-lav-deep" onClick={() => setRestoring(true)}>从备份恢复</button>
        <button className="block text-lav-deep" onClick={() => setBinOpen(true)}>🗑️ 回收站{binned ? ` · ${binned} 项` : ''}</button>
        <button className="block text-lav-deep" onClick={() => go('health')}>🩺 资料健康{health?.issues.length ? ` · ${health.issues.length} 项建议` : ''}</button>
        <p className="text-muted">已登录：{email}</p>
        <button className="block text-muted" onClick={() => signOut(auth)}>退出登录</button>
      </div>
      {restoring && <RestoreSheet onClose={() => setRestoring(false)} />}
      {binOpen && <TrashSheet onClose={() => setBinOpen(false)} />}
      {searching && <SearchSheet go={(p, t) => { setSearching(false); go(p, t) }} onClose={() => setSearching(false)} />}
    </>
  )
}
