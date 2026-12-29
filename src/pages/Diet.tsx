import { useState } from 'react'
import { monthDay } from '../lib/calendar'
import { daysBetween, nowTime } from '../lib/dates'
import { ACTIVITY, builtinPicks, daySummary, defaultSlot, kcalText, latestWeight, mealHints, minePicks, PACES, recentPicks, recipePicks, searchPicks, suggestedKcal, weeklyChange, weightProgress, weightSeries, type FoodPick } from '../lib/diet'
import { SLOTS, slotName } from '../lib/meals'
import { qtyText } from '../lib/recipes'
import { blankDay, sameValue } from '../lib/wellness'
import { deleteFood, deleteMyFood, saveDay, saveFood, saveMyFood, saveWellnessSettings, useFoodLog, useMeals, useMyFoods, useRecipes } from '../store'
import type { DietSettings, FoodEntry, MealSlot, MyFood, WellDay, WellnessSettings } from '../types'
import { btn, card, chip, EmojiInput, Field, heading, input, label, Sheet } from '../ui'

const QTYS = [0.5, 1, 1.5, 2]
// 数字：逗号当小数点（60,5）；空的、不是正数的是 null
const num = (s: string) => {
  const t = s.trim().replace(',', '.')
  return t && Number.isFinite(Number(t)) && Number(t) > 0 ? Number(t) : null
}
// 千卡：逗号当千位（1,500）
const kcalNum = (s: string) => num(s.replace(/,/g, ''))
const round1 = (n: number) => Math.round(n * 10) / 10

function SlotChips({ slot, onPick }: { slot: MealSlot; onPick: (s: MealSlot) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {SLOTS.map(([s, n]) => <button key={s} className={chip(slot === s) + ' px-3! py-1! text-xs'} onClick={() => onPick(s)}>{n}</button>)}
    </div>
  )
}

// 吃了几份：½ 1 1½ 2，也可以自己打；自己打的看不懂或清空了就回到 1 份
function QtyPicker({ qty, onPick }: { qty: number; onPick: (q: number) => void }) {
  const [text, setText] = useState(QTYS.includes(qty) ? '' : String(Math.round(qty * 100) / 100))
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {QTYS.map((q) => <button key={q} className={chip(qty === q && !text) + ' px-3!'} onClick={() => { setText(''); onPick(q) }}>{qtyText(q)}</button>)}
      <input aria-label="几份" className={input + ' w-20! px-3! py-1.5!'} inputMode="decimal" value={text} placeholder="其他" onChange={(e) => { setText(e.target.value); onPick(num(e.target.value) ?? 1) }} />
    </div>
  )
}

// 我的食物（内置表没有的）：新加一样，或改、删已经有的
function MyFoodSheet({ food, name: start, onSaved, onClose }: { food?: MyFood; name: string; onSaved?: (p: FoodPick) => void; onClose: () => void }) {
  const [name, setName] = useState(food?.name ?? start)
  const [emoji, setEmoji] = useState(food?.emoji ?? '🍽️')
  const [serving, setServing] = useState(food?.serving ?? '1 份')
  const [kcal, setKcal] = useState(food ? String(food.kcal) : '')
  const k = kcalNum(kcal)
  const ok = !!name.trim() && k !== null
  function save() {
    if (!ok) return
    const f = { id: food?.id ?? '', name: name.trim(), emoji, kcal: Math.round(k!), serving: serving.trim() || '1 份', createdAt: food?.createdAt ?? Date.now() }
    const id = saveMyFood(f, food)
    onSaved?.({ key: `m:${id}`, name: f.name, emoji, kcal: f.kcal, serving: f.serving, ref: `mine:${id}` })
    onClose()
  }
  return (
    <Sheet title={food ? '改我的食物' : '自己加一样'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={emoji} onChange={setEmoji} />
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="名称，例如 妈妈煮的汤" />
      </div>
      <Field name="一份是多少 · 一份几千卡">
        <div className="grid grid-cols-2 gap-2">
          <input className={input + ' min-w-0'} value={serving} onChange={(e) => setServing(e.target.value)} placeholder="1 碗" />
          <input className={input + ' min-w-0'} inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="千卡，例如 250" />
        </div>
      </Field>
      <p className="mt-2 text-xs text-muted">不知道的话，找包装上的营养标签，或用差不多的东西估一下。已经记过的不会跟着改。</p>
      <div className="mt-5 flex items-center gap-4">
        {food && <button className="text-sm text-muted" onClick={() => { if (confirm(`删除「${food.name}」？已经记过的不受影响，30 天内可以在首页「回收站」还原。`)) { deleteMyFood(food.id); onClose() } }}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>{food ? '保存' : '存进「我的」'}</button>
      </div>
    </Sheet>
  )
}

type Tab = 'recent' | 'common' | 'mine' | 'recipes'
const TABS: [Tab, string][] = [['recent', '最近'], ['common', '常见'], ['mine', '我的'], ['recipes', '食谱']]

// 加吃的：搜索或从标签里选一样，选几份、哪一餐，加进去
// 快速添加也用这个面板：存好时 onSaved
export function AddFoodSheet({ date, slot: start, foods, onClose, onSaved }: { date: string; slot: MealSlot; foods: FoodEntry[]; onClose: () => void; onSaved?: (id: string, title: string) => void }) {
  const mine = useMyFoods()
  const recipes = useRecipes()
  const recent = recentPicks(foods)
  const [tab, setTab] = useState<Tab>(recent.length ? 'recent' : 'common')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<FoodPick | null>(null)
  const [qty, setQty] = useState(1)
  const [slot, setSlot] = useState(start)
  const [adding, setAdding] = useState(false)
  const [editingMine, setEditingMine] = useState<MyFood | null>(null)
  const lists: Record<Tab, FoodPick[]> = { recent, common: builtinPicks(), mine: minePicks(mine ?? []), recipes: recipePicks(recipes ?? []) }
  // 打了字就搜全部；同名的留第一个（我的 → 食谱 → 常见，自己的优先）
  const shown = q.trim()
    ? searchPicks([...lists.mine, ...lists.recipes, ...lists.common], q).filter((p, i, all) => all.findIndex((x) => x.name === p.name) === i)
    : lists[tab]
  const mineOf = (p: FoodPick) => (p.ref?.startsWith('mine:') ? mine?.find((f) => f.id === p.ref!.slice(5)) : undefined)
  function add() {
    if (!picked) return
    const id = saveFood({ id: '', date, slot, name: picked.name, emoji: picked.emoji, qty, serving: picked.serving, kcal: Math.round(picked.kcal * qty), ref: picked.ref, createdAt: Date.now() })
    onSaved?.(id, picked.name)
    onClose()
  }
  return (
    <Sheet title={`加到${slotName(slot)}`} onClose={onClose}>
      <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 搜索，例如 roti、鸡饭" />
      {!q.trim() && (
        <div className="mt-3 flex gap-2">
          {TABS.map(([t, n]) => <button key={t} className={chip(tab === t) + ' px-3!'} onClick={() => setTab(t)}>{n}</button>)}
        </div>
      )}
      <ul className={card + ' mt-3 max-h-64 divide-y divide-line overflow-y-auto px-4'}>
        {shown.map((p) => {
          const own = tab === 'mine' && !q.trim() ? mineOf(p) : undefined
          return (
            <li key={p.key} className="flex items-center">
              <button className={`flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left text-sm ${picked?.key === p.key ? 'text-lav-deep' : ''}`} onClick={() => { setPicked(p); setQty(1) }}>
                <span className="text-lg">{p.emoji}</span>
                <span className="min-w-0 flex-1 break-words">{p.name}<span className="ml-1 text-xs text-muted">{p.serving}</span></span>
                <span className="shrink-0 text-xs text-muted tabular-nums">{p.kcal}</span>
                {picked?.key === p.key && <span aria-hidden>✓</span>}
              </button>
              {own && <button aria-label={`改「${own.name}」`} className="shrink-0 py-2.5 pl-3 text-xs text-muted" onClick={() => setEditingMine(own)}>改</button>}
            </li>
          )
        })}
        {!shown.length && (
          <li className="py-4 text-center text-sm text-muted">
            {tab === 'mine' && !q.trim() ? '还没有自己加的' : tab === 'recipes' && !q.trim() ? '食谱填了「每份卡路里」才会在这里' : tab === 'recent' && !q.trim() ? '还没有记过' : '找不到'}
          </li>
        )}
      </ul>
      <button className="mt-2 text-sm text-lav-deep" onClick={() => setAdding(true)}>＋ 自己加一样{q.trim() && `「${q.trim()}」`}</button>

      {picked && (
        <>
          <Field name={`吃了多少 · ${picked.name}（一份 ${picked.serving}）`}>
            <QtyPicker key={picked.key} qty={qty} onPick={setQty} />
          </Field>
          <Field name="哪一餐">
            <SlotChips slot={slot} onPick={setSlot} />
          </Field>
          <p className="mt-3 text-sm">约 <b className="font-semibold">{kcalText(picked.kcal * qty)}</b> 千卡</p>
        </>
      )}
      <button className={btn + ' mt-5 w-full'} disabled={!picked} onClick={add}>加进{slotName(slot)}</button>
      {adding && <MyFoodSheet name={q.trim()} onSaved={(p) => { setPicked(p); setQty(1); setTab('mine'); setQ('') }} onClose={() => setAdding(false)} />}
      {editingMine && <MyFoodSheet food={editingMine} name="" onSaved={(p) => picked?.key === p.key && setPicked(p)} onClose={() => setEditingMine(null)} />}
    </Sheet>
  )
}

// 改一笔：几份、哪一餐、删掉（千卡按原本一份的数字重算）
function FoodSheet({ f, onClose }: { f: FoodEntry; onClose: () => void }) {
  const [qty, setQty] = useState(f.qty)
  const [slot, setSlot] = useState(f.slot)
  const per = f.kcal / (f.qty || 1)
  return (
    <Sheet title={`${f.emoji} ${f.name}`} onClose={onClose}>
      <Field name={`吃了多少（一份 ${f.serving}）`}><QtyPicker qty={qty} onPick={setQty} /></Field>
      <Field name="哪一餐"><SlotChips slot={slot} onPick={setSlot} /></Field>
      <p className="mt-3 text-sm">约 <b className="font-semibold">{kcalText(per * qty)}</b> 千卡</p>
      <div className="mt-6 flex items-center gap-4">
        <button className="text-sm text-muted" onClick={() => { if (confirm(`删除「${f.name}」这一笔？30 天内可以在首页「回收站」还原。`)) { deleteFood(f); onClose() } }}>删除</button>
        <button className={btn + ' flex-1'} onClick={() => { saveFood({ ...f, qty, slot, kcal: Math.round(per * qty) }, f); onClose() }}>保存</button>
      </div>
    </Sheet>
  )
}

// 减肥目标：建议的每天千卡跟着填的数字变；第一次存时记下开始体重和日期。
// 「现在体重」和最近一次记的不一样时，也记进今天的体重（和「今天」那页同一份）
function SettingsSheet({ s, days, weight, today, onClose }: { s: DietSettings | null; days: Record<string, WellDay>; weight: number | null; today: string; onClose: () => void }) {
  const [f, setF] = useState<DietSettings>(s ?? { sex: 'f', birthYear: 0, height: 0, activity: 'light', targetWeight: 0, pace: 0.5, kcal: null, addExercise: true, startWeight: 0, startDate: today })
  const start = {
    birthYear: s ? String(s.birthYear) : '', height: s ? String(s.height) : '', now: weight === null ? '' : String(weight),
    target: s ? String(s.targetWeight) : '', kcal: s?.kcal ? String(s.kcal) : '',
  }
  const [text, setText] = useState(start)
  const set = (p: Partial<DietSettings>) => setF({ ...f, ...p })
  const t = (k: keyof typeof text) => (e: { target: { value: string } }) => setText({ ...text, [k]: e.target.value })
  const thisYear = Number(today.slice(0, 4))
  const year = num(text.birthYear)
  const height = num(text.height)
  const now = num(text.now)
  const target = num(text.target)
  const ownKcal = text.kcal.trim() ? kcalNum(text.kcal) : null
  // 每一格看得懂、在合理的范围里才能存；不对的写一句为什么
  const problem =
    year === null || !Number.isInteger(year) || year < 1900 || year > thisYear - 5 ? '出生年份写 4 位数字，例如 1995'
      : height === null || height < 100 || height > 250 ? '身高写公分，例如 162'
        : now === null || now < 20 || now > 300 ? '现在体重写公斤，例如 60.5'
          : target === null || target < 20 || target > 300 ? '目标体重写公斤，例如 55'
            : target >= now ? '目标体重要比现在轻（这里是算减肥的）'
              : text.kcal.trim() && (ownKcal === null || ownKcal < 800) ? '自己填的每天目标写数字，至少 800'
                : null
  const ok = !problem
  const suggested = ok ? suggestedKcal({ ...f, birthYear: year!, height: height! }, now!, thisYear) : null
  const dirty = !sameValue(text, start) || (s ? !sameValue(f, s) : true)

  function save(restart = false) {
    if (!ok) return
    const first = !s || restart
    if (now !== weight) saveDay(today, { ...(days[today] ?? blankDay()), weight: round1(now!) })
    saveWellnessSettings({
      diet: {
        ...f, birthYear: year!, height: height!, targetWeight: round1(target!), kcal: ownKcal === null ? null : Math.round(ownKcal),
        startWeight: first ? round1(now!) : f.startWeight, startDate: first ? today : f.startDate,
      },
    })
    onClose()
  }
  function close() {
    if (dirty && !confirm('还没保存，确定不要了吗？')) return
    onClose()
  }
  return (
    <Sheet title="减肥目标" onClose={close}>
      <div className="grid grid-cols-2 gap-x-2 gap-y-3">
        <div>
          <p className={label + ' mb-1.5'}>性别</p>
          <div className="flex gap-2">{([['f', '女'], ['m', '男']] as const).map(([v, n]) => <button key={v} className={chip(f.sex === v) + ' px-3!'} onClick={() => set({ sex: v })}>{n}</button>)}</div>
        </div>
        <div><p className={label + ' mb-1.5'}>出生年份</p><input className={input + ' min-w-0'} inputMode="numeric" value={text.birthYear} onChange={t('birthYear')} placeholder="1995" /></div>
        <div><p className={label + ' mb-1.5'}>身高 cm</p><input className={input + ' min-w-0'} inputMode="decimal" value={text.height} onChange={t('height')} placeholder="162" /></div>
        <div><p className={label + ' mb-1.5'}>现在体重 kg</p><input className={input + ' min-w-0'} inputMode="decimal" value={text.now} onChange={t('now')} placeholder="60.5" /></div>
        <div><p className={label + ' mb-1.5'}>目标体重 kg</p><input className={input + ' min-w-0'} inputMode="decimal" value={text.target} onChange={t('target')} placeholder="55" /></div>
      </div>
      <Field name="平常多活动">
        <div className="flex flex-wrap gap-2">{ACTIVITY.map(([a, n]) => <button key={a} className={chip(f.activity === a) + ' px-3!'} onClick={() => set({ activity: a })}>{n}</button>)}</div>
      </Field>
      <Field name="每周减多少">
        <div className="flex flex-wrap gap-2">{PACES.map((p) => <button key={p} className={chip(f.pace === p) + ' px-3!'} onClick={() => set({ pace: p })}>{p} kg</button>)}</div>
      </Field>
      <div className="mt-4 rounded-2xl bg-lav-soft px-4 py-3">
        <p className="text-xs text-muted">建议每天吃</p>
        <p className="font-title text-3xl">{suggested ? kcalText(suggested) : '—'} <span className="font-sans text-sm text-muted">千卡</span></p>
        <p className="mt-1 text-xs text-muted">按身高、年龄、体重和活动量算的大概数字，最少不会低于 1,200。</p>
      </div>
      <Field name="自己填每天目标（留空用建议的）">
        <input className={input} inputMode="numeric" value={text.kcal} onChange={t('kcal')} placeholder={suggested ? String(suggested) : '例如 1500'} />
      </Field>
      <label className="mt-4 flex items-center justify-between text-sm">
        运动消耗加回「还可以吃」
        <input type="checkbox" className="size-5 accent-lav-deep" checked={f.addExercise} onChange={(e) => set({ addExercise: e.target.checked })} />
      </label>
      {problem && <p className="mt-3 text-xs text-muted">{problem}</p>}
      {s && <p className="mt-3 text-xs text-muted">从 {monthDay(s.startDate)} 开始，开始体重 {s.startWeight} kg。现在体重改了会记进今天的体重。</p>}
      <div className="mt-6 flex items-center gap-4">
        {s && <button className="text-sm text-muted disabled:opacity-50" disabled={!ok} onClick={() => { if (confirm('用现在的体重、从今天重新开始算？')) save(true) }}>从今天重新开始</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={() => save()}>保存</button>
      </div>
    </Sheet>
  )
}

// 最近 30 天的体重线：横轴按日期（隔几天没记，线也隔开那么远）
function Spark({ series }: { series: { date: string; w: number }[] }) {
  if (series.length < 2) return null
  const ws = series.map((p) => p.w)
  const lo = Math.min(...ws)
  const hi = Math.max(...ws)
  const span = Math.max(daysBetween(series[0].date, series[series.length - 1].date), 1)
  const y = (w: number) => (hi === lo ? 40 : 8 + ((hi - w) / (hi - lo)) * 64)
  const x = (d: string) => (daysBetween(series[0].date, d) / span) * 292 + 4
  const last = series[series.length - 1]
  return (
    <svg viewBox="0 0 300 80" className="mt-3 h-20 w-full" role="img" aria-label={`最近体重，从 ${ws[0]} 到 ${last.w} kg`}>
      <polyline fill="none" stroke="var(--color-lav-deep)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={series.map((p) => `${x(p.date)},${y(p.w)}`).join(' ')} />
      <circle cx={x(last.date)} cy={y(last.w)} r="4" fill="var(--color-lav-deep)" />
    </svg>
  )
}

const Num = ({ v, name }: { v: string; name: string }) => <span><b className="block text-base font-semibold text-ink tabular-nums">{v}</b>{name}</span>

export default function Diet({ date, today, days, settings }: { date: string; today: string; days: Record<string, WellDay>; settings: WellnessSettings }) {
  const foods = useFoodLog()
  const meals = useMeals()
  const recipes = useRecipes()
  const [adding, setAdding] = useState<MealSlot | null>(null)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [setup, setSetup] = useState(false)
  if (!foods) return <p className="pt-16 text-center text-muted">载入中…</p>
  const s = settings.diet ?? null
  const d = daySummary(foods, days, s, date)
  const hints = meals && recipes ? mealHints(meals, recipes, foods, date) : []
  const logged = latestWeight(days, today)
  const current = logged ?? s?.startWeight ?? null
  const slots = SLOTS.filter(([slot]) => d.bySlot.has(slot) || hints.some((h) => h.meal.slot === slot))
  const series = weightSeries(days, today)
  const week = weeklyChange(series)
  const weekText = week === null ? '' : Math.abs(round1(week)) === 0 ? '最近一个月体重差不多没变。' : `最近一个月平均每周${week < 0 ? '减' : '增加'} ${Math.abs(round1(week))} kg。`
  const room = d.target === null ? 0 : d.target + (s?.addExercise ? (d.burned ?? 0) : 0)

  return (
    <>
      <section className={card + ' mt-4 px-5 py-4'}>
        {d.left !== null ? (
          <>
            <p className="flex items-baseline gap-2">
              <span className="font-title text-4xl tabular-nums">{kcalText(Math.abs(d.left))}</span>
              <span className="text-sm text-muted">{d.left >= 0 ? '千卡 还可以吃' : `千卡 ${date === today ? '今天' : '那天'}多吃了`}</span>
            </p>
            <span className="mt-3 block h-2 overflow-hidden rounded-full bg-lav-soft">
              <span className="block h-full rounded-full bg-lav-deep" style={{ width: `${Math.min(d.eaten / (room || 1), 1) * 100}%` }} />
            </span>
            <div className="mt-3 grid grid-cols-3 text-center text-xs text-muted">
              <Num v={kcalText(d.eaten)} name="吃了" />
              <Num v={d.burned === null ? '—' : kcalText(d.burned)} name="运动消耗" />
              <Num v={kcalText(d.target!)} name="目标" />
            </div>
          </>
        ) : (
          <>
            <p className="flex items-baseline gap-2"><span className="font-title text-4xl tabular-nums">{kcalText(d.eaten)}</span><span className="text-sm text-muted">千卡 吃了</span></p>
            {!!d.burned && <p className="mt-1 text-xs text-muted">运动消耗约 {kcalText(d.burned)} 千卡</p>}
          </>
        )}
        {!s && <button className="mt-3 w-full text-sm text-lav-deep" onClick={() => setSetup(true)}>设定减肥目标，算出每天可以吃多少 ›</button>}
      </section>

      {slots.map(([slot, name]) => {
        const list = d.bySlot.get(slot) ?? []
        const sum = list.reduce((x, f) => x + f.kcal, 0)
        return (
          <section key={slot} className="mt-5">
            <p className={heading + ' mb-2 px-1'}>{name}{sum > 0 && ` · ${kcalText(sum)}`}</p>
            {list.length > 0 && (
              <ul className={card + ' divide-y divide-line px-4'}>
                {list.map((f) => (
                  <li key={f.id}>
                    <button className="flex w-full items-center gap-3 py-2.5 text-left text-sm" onClick={() => setEditing(f)}>
                      <span className="text-lg">{f.emoji}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words">{f.name}</span>
                        <span className="block text-xs text-muted">{f.qty === 1 ? f.serving : `${qtyText(f.qty)} × ${f.serving}`}{f.ref?.startsWith('meal:') && ' · 餐单'}</span>
                      </span>
                      <span className="shrink-0 text-muted tabular-nums">{kcalText(f.kcal)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {hints.filter((h) => h.meal.slot === slot).map((h) => (
              <button
                key={h.meal.id}
                className="mt-2 w-full rounded-2xl border border-dashed border-lav-edge px-4 py-2.5 text-left text-sm text-lav-deep"
                onClick={() => saveFood({ id: '', date, slot, name: h.recipe.name, emoji: h.recipe.emoji, qty: h.qty, serving: '1 份', kcal: h.kcal, ref: `meal:${h.meal.id}`, createdAt: Date.now() })}
              >
                餐单上排了：{h.recipe.emoji} {h.recipe.name} · 一份约 {kcalText(h.kcal)} 千卡　点一下加进来
              </button>
            ))}
          </section>
        )
      })}

      <button className={btn + ' mt-5 w-full'} onClick={() => setAdding(defaultSlot(date, today, nowTime()))}>＋ 加吃的</button>

      {s && current !== null && (() => {
        const p = weightProgress(s, current)
        return (
          <section className="mt-6">
            <p className={heading + ' mb-2 px-1'}>体重进度</p>
            <div className={card + ' px-5 py-4'}>
              <p className="flex items-baseline gap-2">
                <span className="font-title text-4xl tabular-nums">{Math.abs(round1(p.lost))}</span>
                <span className="text-sm text-muted">kg {p.lost >= 0 ? '减掉了' : '比开始多了'}{p.toGo > 0 ? ` · 还差 ${round1(p.toGo)} kg` : ' · 到目标了'}</span>
              </p>
              <span className="mt-3 block h-2 overflow-hidden rounded-full bg-lav-soft"><span className="block h-full rounded-full bg-lav-deep" style={{ width: `${p.pct * 100}%` }} /></span>
              <div className="mt-3 grid grid-cols-3 text-center text-xs text-muted">
                <Num v={String(s.startWeight)} name={`开始 ${monthDay(s.startDate)}`} />
                <Num v={String(current)} name="现在" />
                <Num v={String(s.targetWeight)} name="目标" />
              </div>
              <Spark series={series} />
              <p className="mt-2 text-xs text-muted">{weekText}体重在「今天」那页记。</p>
            </div>
          </section>
        )
      })()}

      <button className="mt-5 block w-full text-center text-sm text-muted" onClick={() => setSetup(true)}>⚙ 减肥目标设定</button>

      {adding && <AddFoodSheet date={date} slot={adding} foods={foods} onClose={() => setAdding(null)} />}
      {editing && <FoodSheet key={editing.id} f={editing} onClose={() => setEditing(null)} />}
      {setup && <SettingsSheet s={s} days={days} weight={logged ?? s?.startWeight ?? null} today={today} onClose={() => setSetup(false)} />}
    </>
  )
}
