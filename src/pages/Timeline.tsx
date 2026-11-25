import { useEffect, useMemo, useRef, useState } from 'react'
import { orNull } from '../lib/text'
import { byMonth, timeline, TL_KINDS, type TLKind } from '../lib/timeline'
import { useCollections, useEntries, useEvents, useGoals, useItems, useRecipes, useSavingGoals } from '../store'
import type { Module, Target } from '../types'
import { chip, chipRow, label, useToday } from '../ui'
import { Thumb } from './Photos'

// 生活时间线：规则在 lib/timeline；新的在上面，按月分组，先放 40 条
const PAGE = 40
// 每一类的小圆点颜色（和文字一起出现，不只靠颜色分）
// 每一类一个分得开的颜色（每个主题、深浅都不会撞色）；旁边有字，不只靠颜色分
const DOT: Record<TLKind, string> = { journal: 'bg-lav-edge', goal: 'bg-ink', collection: 'bg-note', event: 'bg-muted', recipe: 'bg-star', saving: 'bg-good' }

// 跳去模块再按返回：回到原来选的那一类、放了几条、卷到哪（记在页面外）
let lastTimeline: { kind: TLKind | null; shown: number; y: number } | null = null

export default function Timeline({ target, onJump }: { target: Target | null; onJump: (m: Module, t: Target) => void }) {
  const today = useToday()
  const [back] = useState(() => (target ? lastTimeline : null)) // 从首页进来是 null：从头看
  const [kind, setKind] = useState<TLKind | null>(back?.kind ?? null)
  const [shown, setShown] = useState(back?.shown ?? PAGE)
  const go = (m: Module, t: Target) => {
    lastTimeline = { kind, shown, y: scrollY }
    onJump(m, t)
  }

  const entries = useEntries()
  const goals = useGoals()
  const collections = useCollections()
  const items = useItems()
  const events = useEvents()
  const recipes = useRecipes()
  const savings = useSavingGoals()
  const all = useMemo(
    () => (entries && goals && collections && items && events && recipes && savings ? orNull(() => timeline({ entries, goals, folders: collections.folders, items, events, recipes, savings }, today)) : null),
    [entries, goals, collections, items, events, recipes, savings, today],
  )
  const list = all?.filter((x) => !kind || x.kind === kind) ?? []
  // 回来时资料读到了再卷回原来的地方（只卷一次）
  const scrolled = useRef(false)
  useEffect(() => {
    if (!all || scrolled.current) return
    scrolled.current = true
    if (back?.y) scrollTo(0, back.y)
  }, [all, back])
  const pick = (k: TLKind | null) => {
    setKind(k)
    setShown(PAGE)
  }

  return (
    <>
      <header className="pt-10">
        <p className={label}>TIMELINE</p>
        <h1 className="mt-1 font-title text-5xl">时间线</h1>
      </header>

      <nav className={chipRow + ' mt-1'}>
        <button className={chip(kind === null)} onClick={() => pick(null)}>全部</button>
        {TL_KINDS.map(([k, name]) => <button key={k} className={chip(kind === k)} onClick={() => pick(k)}>{name}</button>)}
      </nav>

      {!all ? (
        <p className="mt-10 text-center text-sm text-muted">载入中…</p>
      ) : !list.length ? (
        <p className="mt-10 text-center font-title text-xl text-muted">{kind ? '这一类还没有' : '写日记、完成目标、看完一本书，都会出现在这里'}</p>
      ) : (
        <>
          {byMonth(list.slice(0, shown)).map((g) => (
            <section key={g.month} className="mt-6">
              <h2 className="px-1 font-title text-2xl">{g.title}</h2>
              <ol className="mt-2 ml-2 border-l-2 border-line">
                {g.items.map((x) => (
                  <li key={x.key} className="relative">
                    <span className={`absolute top-3.5 -left-[7px] size-3 rounded-full ring-4 ring-cream ${DOT[x.kind]}`} />
                    <button className="flex w-full items-start gap-3 py-2 pl-4 text-left active:opacity-60" onClick={() => go(x.go.page, x.go.target)}>
                      <span className="w-9 shrink-0 pt-0.5 text-xs text-muted tabular-nums">{Number(x.date.slice(8))} 日</span>
                      <span className="min-w-0 flex-1">
                        <span className="block">{x.emoji} {x.title}</span>
                        {x.sub && <span className="block text-xs text-muted">{x.sub}</span>}
                      </span>
                      {x.photo && <Thumb id={x.photo} size={44} />}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          {list.length > shown && (
            <button className="mx-auto mt-6 block rounded-full border border-line px-5 py-2 text-sm text-muted active:opacity-70" onClick={() => setShown(shown + PAGE)}>更早的</button>
          )}
        </>
      )}
    </>
  )
}
