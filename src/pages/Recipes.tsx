import { useState } from 'react'
import { dayText } from '../lib/calendar'
import { amountText, blankRecipe, categoriesOf, DIFFICULTIES, filterRecipes, leftovers, pickRandom, searchRecipes, STATUSES, totalTime } from '../lib/recipes'
import { addCooked, newId, saveEntry, saveRecipe, useRecipes, useThumb } from '../store'
import type { Module, Recipe, Target } from '../types'
import { btn, card, chip, chipRow, input, label, Sheet, submitsOnEnter, tabBtn, tabs, useToday } from '../ui'
import { blankEntry } from './EntrySheet'
import { PhotoViewer } from './Photos'
import Grocery from './Grocery'
import Meals from './Meals'
import RecipeSheet from './RecipeSheet'

// 没有照片时的封面底色：按 id 挑一个，同一道菜每次都一样
// 没有封面的食谱：几种淡淡的底色轮流用（跟着主题）
const TINTS = ['var(--color-lav-soft)', 'color-mix(in srgb,var(--color-good) 14%,var(--color-paper))', 'color-mix(in srgb,var(--color-note) 14%,var(--color-paper))', 'color-mix(in srgb,var(--color-star) 18%,var(--color-paper))']
const tint = (id: string) => TINTS[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % TINTS.length]
const statusName = (r: Recipe) => STATUSES.find(([s]) => s === r.status)![1]

// 封面：第一张照片，没有就用 emoji 色块
function Cover({ r, className }: { r: Recipe; className: string }) {
  const url = useThumb(r.photos[0]?.id ?? '')
  return (
    <span className={`grid place-items-center overflow-hidden ${className}`} style={{ background: tint(r.id || 'x') }}>
      {r.photos.length && url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="text-5xl">{r.emoji}</span>}
    </span>
  )
}

function Stars({ value, onPick, size = 'text-lg' }: { value: number | null; onPick?: (n: number | null) => void; size?: string }) {
  return (
    <span className={`inline-flex ${size} text-lav-deep`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onPick ? (
          <button key={n} aria-label={`${n} 星`} className="px-0.5" onClick={() => onPick(value === n ? null : n)}>{value !== null && n <= value ? '★' : '☆'}</button>
        ) : (
          <span key={n}>{value !== null && n <= value ? '★' : '☆'}</span>
        ),
      )}
    </span>
  )
}

// 今天煮了：日期、几颗星、下次要改什么；可以顺便写一篇日记
function CookedSheet({ r, today, onClose }: { r: Recipe; today: string; onClose: () => void }) {
  const [date, setDate] = useState(today)
  const [rating, setRating] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [journal, setJournal] = useState(false)
  function save() {
    let entryId: string | null = null
    if (journal) entryId = saveEntry({ ...blankEntry(date), date, title: `煮了${r.name}`, body: note.trim(), items: [], createdAt: Date.now(), updatedAt: Date.now() })
    addCooked(r, { id: newId(), date, rating, note: note.trim(), entryId })
    onClose()
  }
  return (
    <Sheet title="今天煮了" onClose={onClose}>
      <p className="font-title text-xl">{r.emoji} {r.name}</p>
      <div className="mt-4 grid grid-cols-2 items-center gap-3">
        <input type="date" aria-label="哪天" className={input + ' min-w-0 px-3!'} value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <Stars value={rating} onPick={setRating} size="text-2xl" />
      </div>
      <textarea className={input + ' mt-3 min-h-20'} value={note} onChange={(e) => setNote(e.target.value)} placeholder="这次怎么样、下次要改什么（可以不写）" />
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-lav-deep" checked={journal} onChange={(e) => setJournal(e.target.checked)} />也写一篇日记
      </label>
      <button className={btn + ' mt-5 w-full'} onClick={save}>记下来</button>
    </Sheet>
  )
}

// 看一道菜：煮的时候用。份数换算只在这里看，原本的食谱不改；步骤点一下划掉（不存）
function RecipeView({ r, today, onEdit, onClose }: { r: Recipe; today: string; onEdit: () => void; onClose: () => void }) {
  const [serves, setServes] = useState(Math.max(r.servings, 1))
  const [done, setDone] = useState<Set<number>>(new Set())
  const [cooking, setCooking] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)
  const factor = serves / Math.max(r.servings, 1)
  const meta = [
    r.prep !== null && `准备 ${r.prep} 分钟`, r.cook !== null && `煮 ${r.cook} 分钟`,
    r.difficulty && DIFFICULTIES.find(([d]) => d === r.difficulty)![1], r.category, ...r.tags, statusName(r),
  ].filter(Boolean)
  const toggle = (n: number) => {
    const s = new Set(done)
    if (!s.delete(n)) s.add(n)
    setDone(s)
  }
  const link = /^https?:\/\//.test(r.source)
  return (
    <Sheet onClose={onClose}>
      <button className="block w-full" aria-label="看照片" disabled={!r.photos.length} onClick={() => setViewer(0)}>
        <Cover r={r} className="h-40 w-full rounded-3xl" />
      </button>
      <h2 className="mt-3 font-title text-3xl">{r.name}</h2>
      <p className="mt-1 text-sm text-muted">{meta.join(' · ')}</p>
      <div className="mt-1"><Stars value={r.rating} onPick={(rating) => saveRecipe({ ...r, rating }, r)} /></div>

      <div className="mt-4 flex items-center gap-3 text-sm">
        <span className="text-muted">份数</span>
        <button aria-label="少一份" className="grid size-8 place-items-center rounded-full bg-paper shadow-soft" onClick={() => setServes(Math.max(1, serves - 1))}>−</button>
        <b className="tabular-nums">{serves} 人份</b>
        <button aria-label="多一份" className="grid size-8 place-items-center rounded-full bg-paper shadow-soft" onClick={() => setServes(serves + 1)}>＋</button>
        {serves !== r.servings && <span className="text-xs text-muted">原本 {r.servings} 人份</span>}
      </div>

      {r.ingredients.length > 0 && (
        <>
          <p className={label + ' mt-5'}>食材</p>
          <ul className="mt-1">
            {r.ingredients.map((i) => (
              <li key={i.id} className="flex gap-3 border-t border-line py-2 first:border-t-0">
                <span className="min-w-0 flex-1">
                  {i.name}
                  {i.note && <span className="text-sm text-muted">（{i.note}）</span>}
                  {i.alt && <span className="block text-xs text-muted">可以换：{i.alt}</span>}
                </span>
                <span className="shrink-0 text-lav-deep tabular-nums">{amountText(i, factor)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {r.steps.length > 0 && (
        <>
          <p className={label + ' mt-5'}>步骤 · 点一下划掉</p>
          <ol className="mt-1">
            {r.steps.map((s, n) => (
              <li key={n}>
                <button className={`flex w-full gap-3 py-2 text-left leading-relaxed ${done.has(n) ? 'text-muted line-through' : ''}`} onClick={() => toggle(n)}>
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-lav-soft text-xs text-lav-deep no-underline">{n + 1}</span>
                  <span className="min-w-0 flex-1">{s}</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}

      {(r.equipment || r.note || r.source || r.kcal !== null) && (
        <div className="mt-4 space-y-1.5 text-sm">
          {r.equipment && <p><span className="text-muted">厨具：</span>{r.equipment}</p>}
          {r.note && <p className="whitespace-pre-wrap"><span className="text-muted">备注：</span>{r.note}</p>}
          {r.source && <p className="break-all"><span className="text-muted">来源：</span>{link ? <a href={r.source} target="_blank" rel="noreferrer" className="text-lav-deep underline">{r.source}</a> : r.source}</p>}
          {r.kcal !== null && <p><span className="text-muted">每份约 </span>{r.kcal} 千卡</p>}
        </div>
      )}

      {r.cooked.length > 0 && (
        <>
          <p className={label + ' mt-5'}>煮过 {r.cooked.length} 次</p>
          <ul className="mt-1 space-y-1 text-sm">
            {r.cooked.map((c, i) => ({ c, i })).sort((a, b) => b.c.date.localeCompare(a.c.date) || b.i - a.i).map(({ c }) => (
              <li key={c.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-muted">{dayText(c.date)}</span>
                {c.rating !== null && <Stars value={c.rating} size="text-xs" />}
                {c.entryId && <span className="text-xs text-muted">📖 写了日记</span>}
                {c.note && <span className="w-full">{c.note}</span>}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 flex gap-3">
        <button className="rounded-full border border-line px-5 py-2.5" onClick={onEdit}>编辑</button>
        <button className={btn + ' flex-1'} onClick={() => setCooking(true)}>今天煮了</button>
      </div>
      {cooking && <CookedSheet r={r} today={today} onClose={() => setCooking(false)} />}
      {viewer !== null && <PhotoViewer ids={r.photos.map((p) => p.id)} start={viewer} onClose={() => setViewer(null)} />}
    </Sheet>
  )
}

// 用剩下的食材找：打一样按 Enter 变成小标签，下面即时列出可以煮的
function LeftoverSheet({ list, onPick, onClose }: { list: Recipe[]; onPick: (r: Recipe) => void; onClose: () => void }) {
  const [have, setHave] = useState<string[]>([])
  const [text, setText] = useState('')
  const add = () => {
    const t = text.trim()
    if (t && !have.includes(t)) setHave([...have, t])
    setText('')
  }
  const found = leftovers(list, text.trim() ? [...have, text.trim()] : have)
  return (
    <Sheet title="冰箱里有什么" onClose={onClose}>
      <input autoFocus className={input} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => submitsOnEnter(e) && add()} placeholder="打一样按 Enter，例如 鸡蛋" />
      {have.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {have.map((h) => <button key={h} className="rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => setHave(have.filter((x) => x !== h))}>{h} ×</button>)}
        </div>
      )}
      {found.length > 0 ? (
        <ul className={card + ' mt-4 divide-y divide-line px-4'}>
          {found.map(({ recipe, used, missing }) => (
            <li key={recipe.id}>
              <button className="flex w-full items-start gap-3 py-3 text-left" onClick={() => onPick(recipe)}>
                <span className="text-xl leading-6">{recipe.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block">{recipe.name}</span>
                  <span className="block text-xs text-muted">用到 {used.join('、')} · {missing.length ? `还要 ${missing.length > 3 ? `${missing.length} 样` : missing.join('、')}` : '都有了'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        (have.length > 0 || text.trim()) && <p className="mt-6 text-center text-sm text-muted">没有用到这些的食谱</p>
      )}
      <p className="mt-3 text-xs text-muted">只是建议，看名字找的，不保证每样都够。</p>
    </Sheet>
  )
}

// 食谱本：搜索、随便来一道、用剩下的食材找、筛选、卡片
function RecipeBook({ recipes, onView }: { recipes: Recipe[]; onView: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [finding, setFinding] = useState(false)
  const used = new Set(recipes.map((r) => r.category))
  const filters: [string, string][] = [['all', '全部'], ['fav', '最爱'], ['try', '想试'], ...categoriesOf(recipes).filter((c) => used.has(c)).map((c): [string, string] => [c, c])]
  // 选的分类已经没有食谱了（例如刚改了分类）：当作全部
  const active = filters.some(([f]) => f === filter) ? filter : 'all'
  const shown = filterRecipes(searchRecipes([...recipes].sort((a, b) => b.updatedAt - a.updatedAt), q), active)

  return (
    <>
      {recipes.length > 0 && (
        <>
          <input className={input + ' mt-3'} value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 搜索菜名、食材" />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="rounded-2xl border border-line py-2.5 text-sm" disabled={!shown.length} onClick={() => { const r = pickRandom(shown); if (r) onView(r.id) }}>🎲 随便来一道</button>
            <button className="rounded-2xl border border-line py-2.5 text-sm" onClick={() => setFinding(true)}>🥕 用剩下的食材找</button>
          </div>
          <nav className={chipRow + ' -mt-2'}>
            {filters.map(([f, name]) => <button key={f} className={chip(active === f) + ' px-3!'} onClick={() => setFilter(f)}>{name}</button>)}
          </nav>
        </>
      )}

      {shown.length ? (
        <div className="mt-1 grid grid-cols-2 gap-3">
          {shown.map((r) => (
            <button key={r.id} className={card + ' overflow-hidden text-left'} onClick={() => onView(r.id)}>
              <Cover r={r} className="h-24 w-full" />
              <span className="line-clamp-2 break-words px-3 pt-2 font-semibold">{r.name}</span>
              <span className="line-clamp-2 break-words px-3 pb-2.5 text-xs text-muted">{[totalTime(r) ? `${totalTime(r)} 分钟` : '', r.status === 'try' ? r.category ?? '想试' : statusName(r)].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-16 text-center font-title text-xl text-muted">{recipes.length ? '没有符合的食谱' : '存下第一道食谱'}</p>
      )}
      {finding && <LeftoverSheet list={recipes} onPick={(r) => { setFinding(false); onView(r.id) }} onClose={() => setFinding(false)} />}
    </>
  )
}

type Tab = 'recipes' | 'meals' | 'grocery'
const TABS: [Tab, string][] = [['recipes', '食谱'], ['meals', '餐单'], ['grocery', '买菜']]
// 记住上次用的标签，只是方便；读不到就用食谱
const TAB_KEY = 'mylife.recipesTab'
function savedTab(): Tab {
  try {
    const v = localStorage.getItem(TAB_KEY)
    return v === 'meals' || v === 'grocery' ? v : 'recipes'
  } catch {
    return 'recipes'
  }
}

// 食谱模块：食谱 / 餐单 / 买菜三个标签；onJump：跳到别的模块（例如记到记账），按返回回到这里
export default function Recipes({ target, onJump }: { target?: Target | null; onJump: (page: Module, target: Target, back: Target) => void }) {
  const recipes = useRecipes()
  const today = useToday()
  const [tab, setTab] = useState<Tab>(() => (target?.tab === 'meals' || target?.tab === 'grocery' ? target.tab : savedTab()))
  const [viewing, setViewing] = useState<string | null>(target?.tab ? null : (target?.id ?? null))
  const [editing, setEditing] = useState<Recipe | null>(null)
  const [genWeek, setGenWeek] = useState<string | null>(null) // 从餐单按「生成买菜清单」：那一周的某一天

  // 从搜索点进来要停在的买菜清单：换过标签就不再用
  const [arriveList, setArriveList] = useState(target?.tab === 'grocery' ? target.id : undefined)
  function pick(t: Tab) {
    setTab(t)
    setArriveList(undefined)
    try {
      localStorage.setItem(TAB_KEY, t)
    } catch {
      // 存不了就算了
    }
  }

  if (!recipes) return <p className="pt-24 text-center text-muted">载入中…</p>
  const viewed = recipes.find((r) => r.id === viewing)

  return (
    <>
      <header className="flex items-end gap-3 pt-10">
        <div className="min-w-0 flex-1">
          <p className={label}>RECIPES</p>
          <h1 className="mt-1 font-title text-5xl">食谱</h1>
        </div>
        {tab === 'recipes' && <button className={btn + ' mb-1.5 px-4! text-sm'} onClick={() => setEditing(blankRecipe())}>＋ 食谱</button>}
      </header>

      <nav className={tabs + ' mt-6 mb-2'}>
        {TABS.map(([t, name]) => <button key={t} className={tabBtn(tab === t)} onClick={() => pick(t)}>{name}</button>)}
      </nav>

      {tab === 'recipes' && <RecipeBook recipes={recipes} onView={setViewing} />}
      {tab === 'meals' && <Meals recipes={recipes} start={target?.date ?? null} onView={setViewing} onGrocery={(d) => { setGenWeek(d); pick('grocery') }} />}
      {tab === 'grocery' && (
        <Grocery recipes={recipes} start={arriveList} genWeek={genWeek} onGenDone={() => setGenWeek(null)} onSpend={(amount, note) => onJump('finance', { amount, note }, { tab: 'grocery' })} />
      )}

      {viewed && <RecipeView key={viewed.id} r={viewed} today={today} onEdit={() => { setEditing(viewed); setViewing(null) }} onClose={() => setViewing(null)} />}
      {editing && <RecipeSheet key={editing.id || 'new'} recipe={editing} all={recipes} onClose={() => setEditing(null)} />}
    </>
  )
}
