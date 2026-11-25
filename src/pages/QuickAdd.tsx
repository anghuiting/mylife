import { useEffect, useRef, useState } from 'react'
import { blankEvent } from '../lib/calendar'
import { applyDoneAt } from '../lib/collections'
import { nowTime } from '../lib/dates'
import { defaultSlot } from '../lib/diet'
import { waterHabit } from '../lib/wellness'
import { addToDayLog, saveItem, useCategories, useCollections, useEntries, useFinanceSettings, useFoodLog, useHabitLogs, useHabits, useItems, useSavingGoals, useTasks, useWellnessSettings } from '../store'
import type { Folder, Habit, Module, Target, Task } from '../types'
import { Sheet, useBack, useToday } from '../ui'
import { blankItem, ItemSheet } from './CollectionSheets'
import { AddFoodSheet } from './Diet'
import EntrySheet, { blankEntry } from './EntrySheet'
import EventSheet from './EventSheet'
import GoalSheet, { blankGoal } from './GoalSheet'
import TaskSheet from './TaskSheet'
import TxSheet, { blankTx } from './TxSheet'

// 右下角的 ＋：点了再点一样，打开那个模块原本的新增面板；存好后停在原来那页，下面跳出提示。
// 规则见 docs/2026-11-25-quick-add-search-trash-design.md 第 1 节

type Kind = 'task' | 'tx' | 'entry' | 'event' | 'food' | 'item' | 'goal'
const KINDS: Record<Kind, { emoji: string; name: string; module: Module; label: string }> = {
  task: { emoji: '✅', name: '任务', module: 'tasks', label: '任务' },
  tx: { emoji: '💰', name: '记一笔', module: 'finance', label: '记账' },
  entry: { emoji: '📖', name: '日记', module: 'journal', label: '日记' },
  event: { emoji: '📅', name: '事件', module: 'calendar', label: '日历' },
  food: { emoji: '🍽️', name: '记饮食', module: 'wellness', label: '饮食' },
  item: { emoji: '🔖', name: '收藏', module: 'collections', label: '收藏' },
  goal: { emoji: '🎯', name: '目标', module: 'goals', label: '目标' },
}
// 菜单的顺序；water 是喝水 +1（不开面板）
const ORDER: (Kind | 'water')[] = ['task', 'tx', 'entry', 'event', 'food', 'water', 'item', 'goal']

type Toast = { text: string; look?: { module: Module; target: Target }; undo?: () => void }

const blankTask = (today: string): Task => ({ id: '', title: '', notes: '', date: today, someday: false, repeat: 'none', category: null, important: false, status: 'open', closedAt: null, nextId: null, createdAt: 0 })

// 提示条：4 秒后自己消失
function ToastBar({ toast, onLook, onClose }: { toast: Toast; onLook: () => void; onClose: () => void }) {
  useEffect(() => {
    const id = setTimeout(onClose, 4000)
    return () => clearTimeout(id)
  }, [toast, onClose])
  return (
    <div role="status" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-10 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
      <span className="min-w-0 flex-1 truncate">{toast.text}</span>
      {toast.undo && <button className="shrink-0 text-[#cfc4ef]" onClick={() => { toast.undo!(); onClose() }}>撤销</button>}
      {toast.look && <button className="shrink-0 text-[#cfc4ef]" onClick={() => { onLook(); onClose() }}>去看看 ›</button>}
    </div>
  )
}

// page：现在在哪一页（首页是 'home'）；look：「去看看」去那个模块打开那一项，按返回回到这一页
export default function QuickAdd({ page, look }: { page: 'home' | Module; look: (m: Module, t: Target) => void }) {
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState<Kind | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const closeToast = useRef(() => setToast(null)).current

  // 存好了：提示「已加到任务：买牛奶」；在同一个模块里就不用「去看看」
  const saved = (kind: Kind, target: Target, title: string) => {
    const k = KINDS[kind]
    setToast({ text: `${k.emoji} 已加到${k.label}：${title}`, look: k.module === page ? undefined : { module: k.module, target } })
  }

  return (
    <>
      {open && <Menu onPick={(k) => { setOpen(false); setAdding(k) }} onWater={(t) => { setOpen(false); setToast(t) }} onClose={() => setOpen(false)} />}
      <button
        aria-label={open ? '关闭' : '新增'}
        aria-expanded={open}
        className={`fixed bottom-[calc(env(safe-area-inset-bottom)+16px)] z-10 grid size-14 place-items-center rounded-full bg-lav-deep text-3xl leading-none text-white shadow-lg active:opacity-80 ${page === 'home' ? 'right-4' : 'right-[88px]'}`}
        onClick={() => setOpen(!open)}
      >
        {open ? '×' : '＋'}
      </button>
      {adding && <Adder kind={adding} onSaved={saved} onClose={() => setAdding(null)} onGo={(m) => { setAdding(null); look(m, {}) }} />}
      {toast && <ToastBar toast={toast} onLook={() => toast.look && look(toast.look.module, toast.look.target)} onClose={closeToast} />}
    </>
  )
}

// 菜单：打开时才读各模块的资料；还没读到的那一格写「…」不能点
function Menu({ onPick, onWater, onClose }: { onPick: (k: Kind) => void; onWater: (t: Toast) => void; onClose: () => void }) {
  const today = useToday()
  const finance = useFinanceSettings()
  const entries = useEntries()
  const foods = useFoodLog()
  const collections = useCollections()
  const items = useItems()
  const tasks = useTasks()
  const habits = useHabits()
  const logs = useHabitLogs()
  const savings = useSavingGoals()
  const wellness = useWellnessSettings()
  const menu = useRef<HTMLDivElement>(null)
  useBack(onClose)

  const ready: Record<Kind, boolean> = { task: true, tx: !!finance, entry: !!entries, event: true, food: !!foods, item: !!collections && !!items, goal: !!tasks && !!habits && !!logs && !!savings }
  const water: Habit | null = habits && wellness ? waterHabit(habits, wellness.waterHabitId) : null
  const drunk = water && logs ? (logs[water.id]?.[today]?.v ?? 0) : null

  function addWater() {
    if (!water || drunk === null) return
    addToDayLog(water, today, 1)
    onWater({ text: `${water.emoji} ${water.name} ${drunk + 1}/${water.target}${water.unit ? ' ' + water.unit : ''}`, undo: () => addToDayLog(water, today, -1) })
  }

  // 打开时焦点移到第一格；方向键在格子里移动（一排 4 个）
  useEffect(() => {
    menu.current?.querySelector('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      const btns = [...(menu.current?.querySelectorAll('button') ?? [])]
      const i = btns.indexOf(document.activeElement as HTMLButtonElement)
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key]
      if (step && i >= 0) {
        e.preventDefault()
        btns[Math.min(Math.max(i + step, 0), btns.length - 1)].focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const cell = 'flex flex-col items-center gap-1 rounded-2xl py-2.5 text-xs text-ink active:bg-lav-soft disabled:opacity-40'
  return (
    <>
      <div className="fixed inset-0 z-10 bg-ink/20" onClick={onClose} />
      <div ref={menu} role="menu" aria-label="新增" className={`fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-10 mx-auto max-w-md rounded-3xl bg-paper p-2.5 pt-3 shadow-xl`}>
        <p className="mb-1.5 px-2 text-[11px] tracking-[0.25em] text-muted">新增</p>
        <div className="grid grid-cols-4 gap-1">
          {ORDER.map((k) => {
            if (k === 'water')
              return water && (
                <button key={k} role="menuitem" className={cell + ' bg-lav-soft/60'} disabled={drunk === null} onClick={addWater}>
                  <span className="text-[28px] leading-8">{water.emoji}</span>
                  {water.name} +1
                  {drunk !== null && <small className="-mt-0.5 text-[10px] text-muted">今天 {drunk}/{water.target}</small>}
                </button>
              )
            return (
              <button key={k} role="menuitem" className={cell} disabled={!ready[k]} onClick={() => onPick(k)}>
                <span className="text-[28px] leading-8">{ready[k] ? KINDS[k].emoji : '…'}</span>
                {KINDS[k].name}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

// 新增面板：和模块里的是同一个
function Adder({ kind, onSaved, onClose, onGo }: { kind: Kind; onSaved: (k: Kind, t: Target, title: string) => void; onClose: () => void; onGo: (m: Module) => void }) {
  const today = useToday()
  const cats = useCategories()
  const finance = useFinanceSettings()
  const entries = useEntries()
  const foods = useFoodLog()
  const collections = useCollections()
  const items = useItems()
  const tasks = useTasks()
  const habits = useHabits()
  const logs = useHabitLogs()
  const savings = useSavingGoals()
  const [task] = useState(() => blankTask(today))
  const [event] = useState(() => blankEvent(today, today, nowTime()))
  const [slot] = useState(() => defaultSlot(today, today, nowTime()))
  const [folder, setFolder] = useState<Folder | null>(null)

  if (kind === 'task') return <TaskSheet task={task} cats={cats} today={today} onClose={onClose} onSaved={(id, t) => onSaved('task', { id }, t)} />
  if (kind === 'tx' && finance) return <TxSheet tx={blankTx(finance, today)} settings={finance} today={today} onClose={onClose} onSaved={(id, t) => onSaved('tx', { id }, t)} />
  if (kind === 'entry' && entries) return <EntrySheet entry={blankEntry(today)} entries={entries} today={today} onClose={onClose} onSaved={(id, t) => onSaved('entry', { id }, t)} />
  if (kind === 'event') return <EventSheet event={event} occurrence={null} onClose={onClose} onSaved={(id, t) => onSaved('event', { date: event.start, id }, t)} />
  if (kind === 'food' && foods) return <AddFoodSheet date={today} slot={slot} foods={foods} onClose={onClose} onSaved={(_, t) => onSaved('food', { tab: 'diet', date: today }, t)} />
  if (kind === 'goal' && tasks && habits && logs && savings)
    return <GoalSheet goal={blankGoal(today)} today={today} links={{ tasks, habits, logs, savings, today }} onClose={onClose} onSaved={(id, t) => onSaved('goal', { id }, t)} />
  if (kind === 'item' && collections && items) {
    const folders = collections.folders.filter((f) => !f.hidden)
    const f = folder ?? (folders.length === 1 ? folders[0] : null)
    if (f) {
      const save = (patch: Parameters<Parameters<typeof ItemSheet>[0]['onSave']>[0]) => {
        const now = Date.now()
        const id = saveItem(applyDoneAt(f, null, { ...blankItem(f), ...patch, createdAt: now, updatedAt: now }, today))
        onSaved('item', { folderId: f.id, id }, patch.title || f.name)
      }
      return <ItemSheet item={blankItem(f)} folder={f} items={items} onSave={save} onClose={onClose} />
    }
    return (
      <Sheet title={folders.length ? '放到哪个收藏夹' : '还没有收藏夹'} onClose={onClose}>
        {folders.length ? (
          <div className="grid grid-cols-2 gap-2 pb-2">
            {folders.map((x) => (
              <button key={x.id} className="flex items-center gap-2 rounded-2xl bg-white/70 px-4 py-3 text-left active:bg-lav-soft" onClick={() => setFolder(x)}>
                <span className="text-xl">{x.emoji}</span>
                <span className="truncate">{x.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="pb-2">
            <p className="text-sm text-muted">先在收藏里建一个收藏夹。</p>
            <button className="mt-4 rounded-full bg-lav-deep px-6 py-2.5 text-white" onClick={() => onGo('collections')}>去收藏</button>
          </div>
        )}
      </Sheet>
    )
  }
  return null
}
