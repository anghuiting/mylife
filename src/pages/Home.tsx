import { signOut } from 'firebase/auth'
import { useState } from 'react'
import { auth } from '../firebase'
import { homeCollectionText } from '../lib/collections'
import { homeCalendarText } from '../lib/calendar'
import { fromISO, weekday } from '../lib/dates'
import { homeGoalText } from '../lib/goals'
import { monthSummary } from '../lib/finance'
import { todayList } from '../lib/habits'
import { MOODS, onThisDay, photoBytes } from '../lib/journal'
import { buckets } from '../lib/tasks'
import { safely } from '../lib/text'
import { dayMood, formatDuration, sleepMinutes } from '../lib/wellness'
import { exportData, exportJournalPhotos, useCollections, useEntries, useEvents, useGoals, useHabitLogs, useHabits, useItems, useTasks, useTxs, useWellDays } from '../store'
import { card, label, useNow, useToday } from '../ui'
import RestoreSheet from './RestoreSheet'
import { SyncBadge } from './SyncSheet'

export type Module = 'goals' | 'tasks' | 'calendar' | 'habits' | 'finance' | 'journal' | 'wellness' | 'collections'

export const MODULES: { id: Module; emoji: string; name: string }[] = [
  { id: 'goals', emoji: '🎯', name: '目标' },
  { id: 'tasks', emoji: '✅', name: '任务' },
  { id: 'calendar', emoji: '📅', name: '日历' },
  { id: 'habits', emoji: '🌱', name: '习惯' },
  { id: 'finance', emoji: '💰', name: '记账' },
  { id: 'journal', emoji: '📖', name: '日记' },
  { id: 'wellness', emoji: '🌿', name: '健康' },
  { id: 'collections', emoji: '🔖', name: '收藏' },
]

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好'
}

// 首页：每个模块一格，格子里是今天的重点（以后的「总览」从这里长出来）
export default function Home({ go, email }: { go: (m: Module) => void; email: string }) {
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
  const [exporting, setExporting] = useState(false)
  const [restoring, setRestoring] = useState(false)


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
  }
  const mb = entries && items ? (() => { try { return photoBytes([...entries, ...items]) / 1024 / 1024 } catch { return null } })() : null
  const d = fromISO(today)

  return (
    <>
      <header className="flex items-start gap-3 pt-10">
        <div className="min-w-0 flex-1">
          <p className={label}>{`${d.getMonth() + 1}月${d.getDate()}日 ${weekday(today)} · ${greeting()}`}</p>
          <h1 className="mt-1 font-serif text-5xl">MyLife</h1>
        </div>
        <SyncBadge />
      </header>

      <div className="mt-5 grid grid-cols-2 gap-3">
        {MODULES.map((m, i) => (
          // 目标占整行；剩下的是单数格时最后一格也占整行，不会剩一格落单
          <button key={m.id} className={card + ` flex min-h-24 flex-col items-start px-4 py-3 text-left active:opacity-80 ${m.id === 'goals' || (i === MODULES.length - 1 && MODULES.length % 2 === 0) ? 'col-span-2' : ''}`} onClick={() => go(m.id)}>
            <span className="text-xl">{m.emoji}</span>
            <span className="mt-0.5 font-semibold">{m.name}</span>
            <span className="mt-auto pt-1 text-xs text-muted">{text[m.id]}</span>
          </button>
        ))}
      </div>

      <div className="mt-8 space-y-3 px-1 text-sm">
        <button className="block text-lav-deep" onClick={exportData}>导出数据（备份成文件）</button>
        <button className="block text-lav-deep disabled:opacity-50" disabled={exporting} onClick={() => { setExporting(true); exportJournalPhotos().finally(() => setExporting(false)) }}>
          {exporting ? '导出中…' : '导出照片（日记和收藏，单独一个文件）'}
        </button>
        <button className="block text-lav-deep" onClick={() => setRestoring(true)}>从备份恢复</button>
        {mb !== null && <p className="text-muted">照片约 {mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB（免费空间约 1 GB）</p>}
        <p className="text-muted">已登录：{email}</p>
        <button className="block text-muted" onClick={() => signOut(auth)}>退出登录</button>
      </div>
      {restoring && <RestoreSheet onClose={() => setRestoring(false)} />}
    </>
  )
}
