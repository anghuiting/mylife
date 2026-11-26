import { useState } from 'react'
import { monthDay } from '../lib/calendar'
import { addDays, weekday } from '../lib/dates'
import { mealName, mealsByDay, SLOTS, slotName, weekDays } from '../lib/meals'
import { searchRecipes } from '../lib/recipes'
import { sameValue } from '../lib/wellness'
import { addCooked, addTask, deleteMeal, newId, removeCooked, saveMeal, useMeals } from '../store'
import type { Meal, Recipe } from '../types'
import { btn, card, chip, Field, input, Sheet, useToday } from '../ui'

const blankMeal = (date: string): Meal => ({
  id: '', date, slot: 'dinner', recipeId: null, title: '', emoji: '🍽️', servings: 1, note: '', status: 'planned', cookedId: null, createdAt: 0,
})

// 加一餐 / 改一餐：吃什么（从食谱选或直接打字）、几人份、备注；新的可以顺便加一个准备任务；改的可以标煮了、跳过
function MealSheet({ meal, recipes, onView, onClose }: { meal: Meal; recipes: Recipe[]; onView: (id: string) => void; onClose: () => void }) {
  const [f, setF] = useState(meal)
  const [q, setQ] = useState(meal.recipeId ? '' : meal.title)
  const [prep, setPrep] = useState(false)
  const [prepTitle, setPrepTitle] = useState('')
  const [prepDay, setPrepDay] = useState<string | null>(null) // 没自己选就跟着这餐的日期（前一天）
  const prepDate = prepDay ?? addDays(f.date, -1)
  const set = (p: Partial<Meal>) => setF({ ...f, ...p })
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const recipe = f.recipeId ? byId.get(f.recipeId) : undefined
  const gone = !!f.recipeId && !recipe // 选的食谱后来被删了：用存下来的名称
  const name = recipe ? recipe.name : gone ? f.title : q.trim()
  const found = f.recipeId ? [] : searchRecipes(recipes, q).slice(0, 6)
  // 存的样子：选了食谱就抄一份名称和 emoji（食谱被删了还看得到）；没选就用打的字
  const edited = (): Meal => ({ ...f, title: name, emoji: recipe ? recipe.emoji : f.recipeId ? f.emoji : '🍽️', note: f.note.trim() })
  // 改过没有：和打开时的表单比（食谱后来改了名称不算改过）
  const dirty = meal.id ? !sameValue(f, meal) || (!f.recipeId && q.trim() !== (meal.recipeId ? '' : meal.title)) : !!name
  const ok = !!name

  function pick(r: Recipe) {
    set({ recipeId: r.id })
    setQ('')
  }

  function save(next = edited()) {
    if (!ok) return
    if (meal.id) saveMeal(next, meal)
    else {
      saveMeal({ ...next, createdAt: Date.now() })
      if (prep) addTask({ title: prepTitle.trim() || `准备：${name}`, date: prepDate })
    }
    onClose()
  }

  // 煮了：有食谱就在食谱的「煮过」加一条（记下是哪一条，改回时拿掉）
  function cooked() {
    const cookedId = recipe ? newId() : null
    if (recipe && cookedId) addCooked(recipe, { id: cookedId, date: f.date, rating: null, note: '', entryId: null })
    save({ ...edited(), status: 'cooked', cookedId })
  }

  // 跳过、改回还没煮：之前标「煮了」加的那一条拿掉（从有那一条的食谱找，中途换过菜也找得到）
  function unCook(status: Meal['status']) {
    const r = meal.cookedId ? recipes.find((x) => x.cooked.some((c) => c.id === meal.cookedId)) : undefined
    if (r && meal.cookedId) removeCooked(r, meal.cookedId)
    save({ ...edited(), status, cookedId: null })
  }

  // 看食谱会先关掉这个面板：改过就先问
  function view(id: string) {
    if (dirty && !confirm('还没保存，确定不要了吗？')) return
    onView(id)
  }

  function close() {
    if (dirty && !confirm('还没保存，确定不要了吗？')) return
    onClose()
  }

  return (
    <Sheet title={meal.id ? '改一餐' : '加一餐'} onClose={close}>
      <div className="grid grid-cols-2 gap-2">
        <input type="date" aria-label="哪天" className={input + ' min-w-0 px-3!'} value={f.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
        <div className="flex flex-wrap items-center gap-1.5">
          {SLOTS.map(([s, n]) => <button key={s} className={chip(f.slot === s) + ' px-2.5! py-1! text-xs'} onClick={() => set({ slot: s })}>{n}</button>)}
        </div>
      </div>

      <Field name="吃什么">
        {f.recipeId ? (
          <div className="flex items-center gap-2">
            <button className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl bg-lav-soft px-4 py-2.5 text-left disabled:opacity-100" disabled={gone} onClick={() => recipe && view(recipe.id)}>
              <span className="text-xl">{recipe ? recipe.emoji : f.emoji}</span>
              <span className="min-w-0 flex-1 break-words">{name}</span>
              <span className="shrink-0 text-xs text-lav-deep">{gone ? '食谱已删除' : '看食谱 ›'}</span>
            </button>
            <button aria-label="换一道" className="shrink-0 px-2 text-sm text-muted" onClick={() => set({ recipeId: null })}>换</button>
          </div>
        ) : (
          <>
            <input autoFocus={!meal.id} className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="从食谱找，或直接打（例如 外面吃）" />
            {found.length > 0 && (
              <ul className={card + ' mt-2 divide-y divide-line px-4'}>
                {found.map((r) => (
                  <li key={r.id}>
                    <button className="flex w-full items-center gap-3 py-2.5 text-left text-sm" onClick={() => pick(r)}>
                      <span className="text-lg">{r.emoji}</span>
                      <span className="min-w-0 flex-1 break-words">{r.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Field>

      <Field name="几人份 · 备注">
        <div className="flex gap-2">
          <div className="flex shrink-0 items-center rounded-2xl border border-line bg-field px-1">
            <button aria-label="少一份" className="size-8 text-lg text-muted" onClick={() => set({ servings: Math.max(1, f.servings - 1) })}>−</button>
            <span className="w-6 text-center tabular-nums">{f.servings}</span>
            <button aria-label="多一份" className="size-8 text-lg text-muted" onClick={() => set({ servings: f.servings + 1 })}>＋</button>
          </div>
          <input className={input + ' min-w-0'} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="备注（可以不写）" />
        </div>
      </Field>

      {!meal.id && (
        <Field name="准备">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-lav-deep" checked={prep} onChange={(e) => setPrep(e.target.checked)} />加一个准备任务（例如解冻）
          </label>
          {prep && (
            <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
              <input className={input + ' min-w-0'} value={prepTitle} onChange={(e) => setPrepTitle(e.target.value)} placeholder={`准备：${name || '…'}`} />
              <input type="date" aria-label="哪天做" className={input + ' w-40! px-3!'} value={prepDate} onChange={(e) => e.target.value && setPrepDay(e.target.value)} />
            </div>
          )}
        </Field>
      )}

      {meal.id && (
        <div className="mt-5 flex flex-wrap gap-2">
          {meal.status === 'planned' ? (
            <>
              <button className={chip(false)} disabled={!ok} onClick={cooked}>✓ 煮了</button>
              <button className={chip(false)} disabled={!ok} onClick={() => unCook('skipped')}>跳过</button>
            </>
          ) : (
            <button className={chip(false)} disabled={!ok} onClick={() => unCook('planned')}>改回还没煮</button>
          )}
        </div>
      )}

      <div className="mt-6 flex items-center gap-4">
        {meal.id && <button className="text-sm text-muted" onClick={() => { if (confirm('删除这一餐？30 天内可以在首页「回收站」还原。')) { deleteMeal(meal); onClose() } }}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={() => save()}>{meal.id ? '保存' : '加进餐单'}</button>
      </div>
    </Sheet>
  )
}

// 一周的餐单：一天一张小卡，每一餐一行；最下面可以用这周的餐单生成买菜清单
export default function Meals({ recipes, start, onView, onGrocery }: { recipes: Recipe[]; start: string | null; onView: (id: string) => void; onGrocery: (day: string) => void }) {
  const meals = useMeals()
  const today = useToday()
  const [day, setDay] = useState(start ?? today)
  const [editing, setEditing] = useState<Meal | null>(null)
  if (!meals) return <p className="pt-16 text-center text-muted">载入中…</p>
  const week = weekDays(day)
  const byDay = mealsByDay(meals, week[0], week[6])
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const arrow = 'grid size-9 place-items-center rounded-full bg-paper text-muted shadow-soft'
  return (
    <>
      <div className="mt-4 flex items-center justify-between">
        <button aria-label="上一周" className={arrow} onClick={() => setDay(addDays(day, -7))}>‹</button>
        <span className="text-center">
          <b className="font-semibold">{monthDay(week[0])} – {monthDay(week[6])}</b>
          {!week.includes(today) && <button className="block w-full text-xs text-lav-deep" onClick={() => setDay(today)}>回到这周</button>}
        </span>
        <button aria-label="下一周" className={arrow} onClick={() => setDay(addDays(day, 7))}>›</button>
      </div>

      <div className="mt-4 grid gap-3">
        {week.map((d) => (
          <section key={d} className={card + ' px-4 py-2'}>
            <p className="py-1 text-xs text-muted"><b className="font-semibold text-ink">{weekday(d)}</b> · {d === today ? '今天' : monthDay(d)}</p>
            <ul>
              {(byDay.get(d) ?? []).map((m) => {
                const { title, emoji } = mealName(m, byId)
                return (
                  <li key={m.id}>
                    <button className="flex w-full items-center gap-2 border-t border-line py-2 text-left text-sm" onClick={() => setEditing(m)}>
                      <span className="w-8 shrink-0 text-[11px] text-muted">{slotName(m.slot)}</span>
                      <span className={`min-w-0 flex-1 break-words ${m.status === 'skipped' ? 'text-muted line-through' : m.status === 'cooked' ? 'text-muted' : ''}`}>
                        {emoji} {title}{m.servings > 1 && <span className="text-xs text-muted"> · {m.servings} 人份</span>}
                        {m.note && <span className="line-clamp-2 break-words text-xs text-muted">{m.note}</span>}
                      </span>
                      {m.status !== 'planned' && <span className="shrink-0 text-[11px] text-muted">{m.status === 'cooked' ? '✓ 煮了' : '跳过'}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <button className="w-full border-t border-line py-2 text-left text-sm text-lav-deep" onClick={() => setEditing(blankMeal(d))}>＋ 加一餐</button>
          </section>
        ))}
      </div>

      <button className={btn + ' mt-5 w-full'} onClick={() => onGrocery(day)}>🛒 用这周的餐单生成买菜清单</button>
      {editing && <MealSheet key={editing.id || editing.date} meal={editing} recipes={recipes} onView={(id) => { setEditing(null); onView(id) }} onClose={() => setEditing(null)} />}
    </>
  )
}
