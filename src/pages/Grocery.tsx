import { useState } from 'react'
import { formatMoney, parseMoney } from '../lib/finance'
import { addAmount, amountsText, CATEGORIES, estimate, groceryFrom, groupGrocery, guessCategory, mergeInto, parseAmounts, weekDays, weekSources, type Shown, type Source } from '../lib/meals'
import { parseIngredient } from '../lib/recipes'
import { monthDay } from '../lib/calendar'
import { addDays } from '../lib/dates'
import { addGroceryList, deleteGroceryList, newId, renameGroceryList, useGroceryLists, useMeals, writeGroceryItems } from '../store'
import type { GroceryItem, GroceryList, Recipe } from '../types'
import { btn, card, chip, chipRow, EmojiInput, Field, heading, input, label, Sheet, submitsOnEnter, useToday } from '../ui'

// 记住上次看的清单，只是方便
const LIST_KEY = 'mylife.groceryList'
const savedList = () => {
  try {
    return localStorage.getItem(LIST_KEY)
  } catch {
    return null
  }
}

// 改一样：名称、数量（「500 g · 2 只」）、种类、备注、估计价钱，或删掉
function ItemSheet({ listId, item, onClose }: { listId: string; item: Shown; onClose: () => void }) {
  const [name, setName] = useState(item.name)
  const [amounts, setAmounts] = useState(amountsText(item.amounts))
  const [category, setCategory] = useState(item.category)
  const [note, setNote] = useState(item.note)
  const [price, setPrice] = useState(item.price === null ? '' : String(item.price / 100))
  const money = price.trim() ? parseMoney(price) : null
  const badPrice = !!price.trim() && money === null
  const ok = !!name.trim() && !badPrice
  function save() {
    if (!ok) return
    const { id, ...rest } = item
    // 数量没改就照原本的存（文字换回去会少掉一些细节）
    const parsed = amounts === amountsText(item.amounts) ? item.amounts : parseAmounts(amounts)
    writeGroceryItems(listId, [{ id, item: { ...rest, name: name.trim(), amounts: parsed, category, note: note.trim(), price: money } }])
    onClose()
  }
  return (
    <Sheet title="改一样" onClose={onClose}>
      <input className={input + ' font-title text-xl'} value={name} onChange={(e) => setName(e.target.value)} placeholder="名称" />
      <Field name="数量（单位不一样用 · 分开）">
        <input className={input} value={amounts} onChange={(e) => setAmounts(e.target.value)} placeholder="例如 500 g · 2 只" />
      </Field>
      <Field name="种类">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => <button key={c} className={chip(category === c) + ' px-3!'} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
      </Field>
      <Field name="备注 · 估计价钱（RM）">
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <input className={input + ' min-w-0'} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如 要大颗的" />
          <input className={input + ' min-w-0 px-3!'} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="价钱" />
        </div>
      </Field>
      {badPrice && <p className="mt-1 text-xs text-muted">价钱写数字，最多两位小数</p>}
      {item.from.length > 0 && <p className="mt-3 text-xs text-muted">要用的菜：{item.from.join('、')}</p>}
      <div className="mt-6 flex items-center gap-4">
        <button className="text-sm text-muted" onClick={() => { writeGroceryItems(listId, [{ id: item.id, item: null }]); onClose() }}>删除</button>
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}

// 生成：用某一周的餐单，或自己选几道食谱（可以改几人份）；加到哪张清单
function GenerateSheet({ lists, current, recipes, week, onDone, onClose }: {
  lists: GroceryList[]; current: GroceryList; recipes: Recipe[]; week: string | null; onDone: (listId: string) => void; onClose: () => void
}) {
  const meals = useMeals()
  const today = useToday()
  const [mode, setMode] = useState<'week' | 'pick'>('week')
  const [day, setDay] = useState(week ?? today)
  const [off, setOff] = useState<Set<string>>(new Set()) // 这周餐单里不要的菜
  const [picked, setPicked] = useState<Record<string, number>>({}) // 自己选的：食谱 → 几人份
  const [to, setTo] = useState<string>(current.id)
  const days = weekDays(day)
  const fromWeek = meals ? weekSources(meals, recipes, days[0], days[6]) : []
  const sources: Source[] = mode === 'week'
    ? fromWeek.filter((s) => !off.has(s.recipe.id))
    : recipes.filter((r) => picked[r.id]).map((r) => ({ recipe: r, servings: picked[r.id] }))
  // 要加到的清单里，已经有这几道菜的食材（还没买的）：提醒一下，免得同一周生成两次
  const target = lists.find((l) => l.id === to)
  const again = !!target && sources.some((s) => Object.values(target.items).some((x) => !x.checked && x.from.includes(s.recipe.name)))
  const toggle = (set: Set<string>, id: string) => {
    const s = new Set(set)
    if (!s.delete(id)) s.add(id)
    return s
  }
  function run() {
    const generated = groceryFrom(sources)
    let listId = to
    let list: GroceryList | undefined = lists.find((l) => l.id === to)
    if (to === 'new') {
      const name = prompt('新清单的名称', '这周买菜')?.trim()
      if (!name) return
      listId = addGroceryList(name, '🛒')
      list = { id: listId, name, emoji: '🛒', items: {}, createdAt: 0, updatedAt: 0 }
    }
    if (!list) return
    writeGroceryItems(listId, mergeInto(list, generated, newId))
    onDone(listId)
    onClose()
  }
  const arrow = 'grid size-8 place-items-center rounded-full bg-paper text-muted shadow-soft'
  return (
    <Sheet title="生成买菜清单" onClose={onClose}>
      <div className="flex gap-2">
        <button className={chip(mode === 'week') + ' px-3!'} onClick={() => setMode('week')}>一周的餐单</button>
        <button className={chip(mode === 'pick') + ' px-3!'} onClick={() => setMode('pick')}>选几道食谱</button>
      </div>
      {mode === 'week' ? (
        <>
          <div className="mt-4 flex items-center justify-between text-sm">
            <button aria-label="上一周" className={arrow} onClick={() => setDay(addDays(day, -7))}>‹</button>
            <b className="font-semibold">{monthDay(days[0])} – {monthDay(days[6])}</b>
            <button aria-label="下一周" className={arrow} onClick={() => setDay(addDays(day, 7))}>›</button>
          </div>
          {fromWeek.length ? (
            <ul className={card + ' mt-3 divide-y divide-line px-4'}>
              {fromWeek.map(({ recipe, servings }) => (
                <li key={recipe.id}>
                  <label className="flex items-center gap-3 py-2.5 text-sm">
                    <input type="checkbox" className="size-4 accent-lav-deep" checked={!off.has(recipe.id)} onChange={() => setOff(toggle(off, recipe.id))} />
                    <span className="min-w-0 flex-1 break-words">{recipe.emoji} {recipe.name}</span>
                    <span className="shrink-0 text-xs text-muted">共 {servings} 人份</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-center text-sm text-muted">这周的餐单没有排食谱（跳过的、直接打字的不算）</p>
          )}
        </>
      ) : recipes.length ? (
        <ul className={card + ' mt-4 divide-y divide-line px-4'}>
          {recipes.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input type="checkbox" className="size-4 accent-lav-deep" checked={!!picked[r.id]} onChange={(e) => setPicked({ ...picked, [r.id]: e.target.checked ? r.servings || 1 : 0 })} />
                <span className="min-w-0 flex-1 break-words">{r.emoji} {r.name}</span>
              </label>
              {!!picked[r.id] && (
                <span className="flex shrink-0 items-center">
                  <button aria-label="少一份" className="size-7 text-muted" onClick={() => setPicked({ ...picked, [r.id]: Math.max(1, picked[r.id] - 1) })}>−</button>
                  <span className="w-12 text-center text-xs tabular-nums">{picked[r.id]} 人份</span>
                  <button aria-label="多一份" className="size-7 text-muted" onClick={() => setPicked({ ...picked, [r.id]: picked[r.id] + 1 })}>＋</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-center text-sm text-muted">还没有食谱</p>
      )}

      <Field name="加到">
        <div className="flex flex-wrap gap-2">
          {lists.map((l) => <button key={l.id} className={chip(to === l.id) + ' px-3!'} onClick={() => setTo(l.id)}>{l.emoji} {l.name}</button>)}
          <button className={chip(to === 'new') + ' px-3!'} onClick={() => setTo('new')}>新清单</button>
        </div>
      </Field>
      {again && <p className="mt-3 text-xs text-lav-deep">清单里已经有这几道菜的食材（还没买的），再生成会把数量再加一次。</p>}
      <p className="mt-3 text-xs leading-relaxed text-muted">几人份会算进去。一样的食材、一样的单位加起来；单位不一样的分开写，不会乱换算；「适量」的只列一次。清单里还没买的同一样会合起来。</p>
      <button className={btn + ' mt-5 w-full'} disabled={!sources.length} onClick={run}>生成</button>
    </Sheet>
  )
}

// 一张清单的设定：名称、emoji、删掉整张
function ListSheet({ list, onClose }: { list: GroceryList; onClose: () => void }) {
  const [name, setName] = useState(list.name)
  const [emoji, setEmoji] = useState(list.emoji)
  return (
    <Sheet title="这张清单" onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={emoji} onChange={setEmoji} />
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="清单名称" />
      </div>
      <div className="mt-6 flex items-center gap-4">
        <button className="text-sm text-muted" onClick={() => { if (confirm(`删除「${list.name}」整张清单？30 天内可以在首页「回收站」还原。`)) { deleteGroceryList(list.id); onClose() } }}>删除整张</button>
        <button className={btn + ' flex-1'} disabled={!name.trim()} onClick={() => { renameGroceryList(list.id, name.trim(), emoji); onClose() }}>保存</button>
      </div>
    </Sheet>
  )
}

// start：从搜索点进来时停在那张清单
export default function Grocery({ recipes, start, genWeek, onGenDone, onSpend }: { recipes: Recipe[]; start?: string; genWeek: string | null; onGenDone: () => void; onSpend: (amount: number, note: string) => void }) {
  const lists = useGroceryLists()
  const [listId, setListId] = useState(start ?? savedList)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<Shown | null>(null)
  const [setting, setSetting] = useState(false)
  const [generating, setGenerating] = useState(!!genWeek)

  function choose(id: string) {
    setListId(id)
    try {
      localStorage.setItem(LIST_KEY, id)
    } catch {
      // 存不了就算了
    }
  }

  if (!lists) return <p className="pt-16 text-center text-muted">载入中…</p>
  // 还没有清单（第一次用，或全部删掉了）：按一下建一张
  if (!lists.length) {
    return (
      <div className="pt-12 text-center">
        <p className="font-title text-xl text-muted">还没有买菜清单</p>
        <button className={btn + ' mt-5'} onClick={() => choose(addGroceryList('买菜', '🛒'))}>🛒 建一张买菜清单</button>
      </div>
    )
  }
  const list = lists.find((l) => l.id === listId) ?? lists[0]
  const groups = groupGrocery(list.items)
  const total = estimate(list.items)
  const hasGot = Object.values(list.items).some((x) => x.checked)

  function newList() {
    const name = prompt('新清单的名称（例如 日用品）')?.trim()
    if (name) choose(addGroceryList(name, '🧺'))
  }

  // 自己加一样：「牛奶 2 盒」；清单里还没买、同名的就加上去
  function add() {
    const t = text.trim()
    if (!t) return
    const p = parseIngredient(t)
    const g: GroceryItem = { name: p.name, amounts: p.qty === null && !p.unit ? [] : addAmount([], { qty: p.qty, unit: p.unit }), category: guessCategory(p.name), note: p.note, price: null, checked: false, from: [], order: 0 }
    writeGroceryItems(list.id, mergeInto(list, [g], newId))
    setText('')
  }

  const tick = (x: Shown) => {
    const { id, ...rest } = x
    writeGroceryItems(list.id, [{ id, item: { ...rest, checked: !x.checked } }])
  }

  return (
    <>
      <nav className={chipRow + ' -mt-2'}>
        {lists.map((l) => <button key={l.id} className={chip(l.id === list.id) + ' px-3!'} onClick={() => (l.id === list.id ? setSetting(true) : choose(l.id))}>{l.emoji} {l.name}{l.id === list.id && ' ⋯'}</button>)}
        <button className={chip(false) + ' px-3!'} aria-label="新清单" onClick={newList}>＋</button>
      </nav>

      <button className="mt-1 w-full rounded-2xl border border-line py-2.5 text-sm" onClick={() => setGenerating(true)}>🛒 从餐单或食谱生成</button>

      {groups.map(([g, items]) => (
        <section key={g} className="mt-5">
          <p className={heading + ' mb-2 px-1'}>{g}</p>
          <ul className={card + ' divide-y divide-line px-4'}>
            {items.map((x) => (
              <li key={x.id} className={`flex items-center gap-3 ${x.checked ? 'text-muted' : ''}`}>
                <button aria-label={x.checked ? '还没买' : '买了'} className="py-3" onClick={() => tick(x)}>
                  <span className={`grid size-5 place-items-center rounded-md border-2 border-lav-edge text-[10px] text-on-lav ${x.checked ? 'bg-lav' : ''}`}>{x.checked && '✓'}</span>
                </button>
                <button className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left" onClick={() => setEditing(x)}>
                  <span className="min-w-0 flex-1">
                    <span className={`block break-words ${x.checked ? 'line-through' : ''}`}>{x.name}</span>
                    {(x.from.length > 0 || x.note) && <span className="line-clamp-2 break-words text-xs text-muted">{[x.note, x.from.join('、')].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <span className="max-w-[45%] shrink-0 text-right text-sm break-words text-lav-deep tabular-nums">
                    {amountsText(x.amounts)}
                    {x.price !== null && <span className="block text-xs text-muted">{formatMoney(x.price)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groups.length && <p className="mt-12 text-center font-title text-xl text-muted">清单是空的</p>}

      <input className={input + ' mt-5'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => submitsOnEnter(e) && add()} placeholder="＋ 加一样（例如 牛奶 2 盒），按 Enter" />

      <div className="mt-5 flex gap-3">
        <button className="rounded-full border border-line px-5 py-2.5 text-sm disabled:opacity-50" disabled={!hasGot} onClick={() => {
          if (confirm('把买了的都拿掉？（不会进回收站）')) writeGroceryItems(list.id, groups.flatMap(([, xs]) => xs).filter((x) => x.checked).map((x) => ({ id: x.id, item: null })))
        }}>清掉已买的</button>
        <button className={btn + ' flex-1 text-sm'} onClick={() => onSpend(total, list.name)}>记到记账{total > 0 && ` · ${formatMoney(total)}`}</button>
      </div>

      {editing && <ItemSheet key={editing.id} listId={list.id} item={editing} onClose={() => setEditing(null)} />}
      {setting && <ListSheet list={list} onClose={() => setSetting(false)} />}
      {generating && <GenerateSheet lists={lists} current={list} recipes={recipes} week={genWeek} onDone={choose} onClose={() => { setGenerating(false); onGenDone() }} />}
    </>
  )
}
