import { signOut } from 'firebase/auth'
import { useState } from 'react'
import { auth } from '../firebase'
import { homeCollectionText } from '../lib/collections'
import { fromISO, weekday } from '../lib/dates'
import { monthSummary } from '../lib/finance'
import { todayList } from '../lib/habits'
import { MOODS, onThisDay, photoBytes } from '../lib/journal'
import { buckets } from '../lib/tasks'
import { dayMood, formatDuration, sleepMinutes } from '../lib/wellness'
import { exportData, exportJournalPhotos, useCollections, useEntries, useHabitLogs, useHabits, useItems, useTasks, useTxs, useWellDays } from '../store'
import { card, label, useToday } from '../ui'

export type Module = 'tasks' | 'habits' | 'finance' | 'journal' | 'wellness' | 'collections'

export const MODULES: { id: Module; emoji: string; name: string }[] = [
  { id: 'tasks', emoji: '✅', name: '任务' },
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
  const tasks = useTasks()
  const habits = useHabits()
  const logs = useHabitLogs()
  const txs = useTxs()
  const entries = useEntries()
  const days = useWellDays()
  const collections = useCollections()
  const items = useItems()
  const [exporting, setExporting] = useState(false)

  const t = tasks && buckets(tasks, today)
  const h = habits && logs && todayList(habits, logs, today)
  const otd = entries ? onThisDay(entries, today).length : 0
  const monthCount = entries ? entries.filter((e) => e.date.startsWith(today.slice(0, 7))).length : 0
  const mood = days && entries ? dayMood(today, days, entries) : null
  const sleep = days?.[today] ? sleepMinutes(days[today].sleep) : null

  const text: Record<Module, string> = {
    tasks: t ? `今天 ${t.today.length} 件${t.overdue.length ? ` · 过期 ${t.overdue.length} 件` : ''}` : '…',
    habits: h ? (h.total ? `今天完成 ${h.done}/${h.total}` : '今天没有要做的') : '…',
    finance: txs ? `本月支出 RM ${Math.round(monthSummary(txs, today.slice(0, 7)).spend / 100).toLocaleString('en-US')}` : '…',
    journal: entries ? (otd ? `那年今天 ${otd} 篇` : `本月 ${monthCount} 篇`) : '…',
    wellness: days ? [mood && `${MOODS[mood - 1].emoji} ${MOODS[mood - 1].name}`, sleep !== null && `睡 ${formatDuration(sleep)}`].filter(Boolean).join(' · ') || '今天还没记' : '…',
    collections: collections && items ? homeCollectionText(collections.folders, items) : '…',
  }
  const mb = entries && items ? photoBytes([...entries, ...items]) / 1024 / 1024 : null
  const d = fromISO(today)

  return (
    <>
      <header className="pt-10">
        <p className={label}>{`${d.getMonth() + 1}月${d.getDate()}日 ${weekday(today)} · ${greeting()}`}</p>
        <h1 className="mt-1 font-serif text-5xl">MyLife</h1>
      </header>

      <div className="mt-5 grid grid-cols-2 gap-3">
        {MODULES.map((m) => (
          <button key={m.id} className={card + ' flex min-h-24 flex-col items-start px-4 py-3 text-left active:opacity-80'} onClick={() => go(m.id)}>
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
        {mb !== null && <p className="text-muted">照片约 {mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB（免费空间约 1 GB）</p>}
        <p className="text-muted">已登录：{email}</p>
        <button className="block text-muted" onClick={() => signOut(auth)}>退出登录</button>
      </div>
    </>
  )
}
