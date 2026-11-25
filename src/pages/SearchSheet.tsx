import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { search, terms, type Hit } from '../lib/search'
import { useBills, useCollections, useEntries, useEvents, useFinanceSettings, useGoals, useGroceryLists, useHabits, useItems, useRecipes, useSavingGoals, useTasks, useTxs, useWellDays } from '../store'
import type { Module, Target } from '../types'
import { card, Sheet, useToday } from '../ui'

// 首页的搜索：一次找遍所有模块；规则在 lib/search。
// 搜的字、展开了哪几组留在这里：点了一条去看，按返回回到首页时重新打开（reopen），还是原来的结果
export const lastSearch = { q: '', expanded: [] as Module[], reopen: false }

const SHOWN = 5 // 每组先列几条

// 比对到的字用紫色加粗（不分大小写）
function Mark({ text, ts }: { text: string; ts: string[] }) {
  const lower = text.toLowerCase()
  const marks: [number, number][] = []
  for (const t of ts) {
    for (let i = lower.indexOf(t); t && i >= 0; i = lower.indexOf(t, i + t.length)) marks.push([i, i + t.length])
  }
  if (!marks.length) return <>{text}</>
  marks.sort((a, b) => a[0] - b[0])
  const out: ReactNode[] = []
  let at = 0
  for (const [s, e] of marks) {
    if (s < at) continue
    out.push(<Fragment key={at}>{text.slice(at, s)}</Fragment>, <b key={'m' + s} className="font-semibold text-lav-deep">{text.slice(s, e)}</b>)
    at = e
  }
  out.push(<Fragment key="end">{text.slice(at)}</Fragment>)
  return <>{out}</>
}

export default function SearchSheet({ go, onClose }: { go: (p: Module, t: Target) => void; onClose: () => void }) {
  const today = useToday()
  const [q, setQ] = useState(lastSearch.q)
  const [expanded, setExpanded] = useState<Module[]>(lastSearch.expanded)
  useEffect(() => {
    lastSearch.q = q
    lastSearch.expanded = expanded
  }, [q, expanded])

  const goals = useGoals()
  const tasks = useTasks()
  const events = useEvents()
  const habits = useHabits()
  const txs = useTxs()
  const bills = useBills()
  const savings = useSavingGoals()
  const financeSettings = useFinanceSettings()
  const entries = useEntries()
  const days = useWellDays()
  const collections = useCollections()
  const items = useItems()
  const recipes = useRecipes()
  const grocery = useGroceryLists()
  const folders = collections?.folders ?? null
  const result = useMemo(
    () => search(q, { goals, tasks, events, habits, txs, bills, savings, financeSettings, entries, days, folders, items, recipes, grocery }, today),
    [q, goals, tasks, events, habits, txs, bills, savings, financeSettings, entries, days, folders, items, recipes, grocery, today],
  )
  const ts = terms(q)

  const open = (h: Hit) => {
    lastSearch.reopen = true
    go(h.go.page, h.go.target)
  }
  const close = () => {
    lastSearch.reopen = false
    onClose()
  }

  return (
    <Sheet onClose={close}>
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-white/70 px-4 py-2.5 focus-within:border-lav">
        <span aria-hidden className="text-muted">🔍</span>
        <input
          autoFocus
          type="search"
          enterKeyHint="search"
          aria-label="搜索"
          className="min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setExpanded([])
          }}
          placeholder="搜任务、日记、记账、收藏、食谱…"
        />
        {q && <button aria-label="清除" className="text-muted" onClick={() => { setQ(''); setExpanded([]) }}>⊗</button>}
      </div>

      {result.groups.map((g) => {
        const all = expanded.includes(g.module)
        const hits = all ? g.hits : g.hits.slice(0, SHOWN)
        return (
          <section key={g.module} className="mt-5">
            <h3 className="mb-1.5 px-1 text-[11px] tracking-[0.2em] text-muted">{g.emoji} {g.name} · {g.hits.length}</h3>
            <ul className={card + ' divide-y divide-line px-4'}>
              {hits.map((h) => (
                <li key={h.key}>
                  <button className="flex w-full items-start gap-3 py-2.5 text-left active:opacity-60" onClick={() => open(h)}>
                    <span className="w-6 shrink-0 text-center text-lg leading-6">{h.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate"><Mark text={h.title} ts={ts} /></span>
                      {h.sub && <span className="block truncate text-xs text-muted"><Mark text={h.sub} ts={ts} /></span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!all && g.hits.length > SHOWN && (
              <button className="mt-1.5 px-1 text-sm text-lav-deep" onClick={() => setExpanded([...expanded, g.module])}>还有 {g.hits.length - SHOWN} 条 ›</button>
            )}
          </section>
        )
      })}

      {ts.length > 0 && !result.groups.length && !result.loading.length && <p className="mt-8 mb-4 text-center text-sm text-muted">没有找到「{q.trim()}」</p>}
      {ts.length > 0 && result.loading.length > 0 && <p className="mt-5 px-1 text-xs text-muted">还在载入：{result.loading.join('、')}…</p>}
    </Sheet>
  )
}
