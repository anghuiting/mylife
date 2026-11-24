import type { Amount, GroceryItem, GroceryList, Meal, MealSlot, Recipe } from '../types'
import { addDays, mondayOf } from './dates'
import { parseQtyText, qtyText } from './recipes'

export const SLOTS: [MealSlot, string][] = [['breakfast', '早餐'], ['lunch', '午餐'], ['dinner', '晚餐'], ['snack', '点心']]
export const slotName = (s: MealSlot) => SLOTS.find(([x]) => x === s)![1]
const slotOrder = (s: MealSlot) => SLOTS.findIndex(([x]) => x === s)

// ---------- 餐单 ----------

// 那一周：周一到周日
export const weekDays = (date: string) => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i))

// 日期 → 那天的餐：按早餐、午餐、晚餐、点心，同一餐按加进去的先后
export function mealsByDay(meals: Meal[], from: string, to: string) {
  const out = new Map<string, Meal[]>()
  for (const m of meals) if (m.date >= from && m.date <= to) out.set(m.date, [...(out.get(m.date) ?? []), m])
  for (const list of out.values()) list.sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot) || a.createdAt - b.createdAt)
  return out
}

// 显示的名称：有食谱而且找得到就用食谱现在的，不然用加的时候存的
export function mealName(m: Meal, recipes: Map<string, Recipe>) {
  const r = m.recipeId ? recipes.get(m.recipeId) : undefined
  return r ? { title: r.name, emoji: r.emoji } : { title: m.title, emoji: m.emoji }
}

export type Source = { recipe: Recipe; servings: number }

// 这段日子的餐单要煮哪些菜：有食谱、没跳过的，同一道合起来、几人份加总；找不到的食谱不算
export function weekSources(meals: Meal[], recipes: Recipe[], from: string, to: string): Source[] {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const out = new Map<string, Source>()
  for (const m of meals) {
    const r = m.recipeId ? byId.get(m.recipeId) : undefined
    if (!r || m.status === 'skipped' || m.date < from || m.date > to) continue
    const s = out.get(r.id)
    if (s) s.servings += m.servings
    else out.set(r.id, { recipe: r, servings: m.servings })
  }
  return [...out.values()]
}

// ---------- 买菜清单 ----------

// 加一份数量：同单位、都有数量就加起来；单位不一样多一项（不换算）；
// 「适量」只留一个，已经有数量就不再加；有了数量把原本的「适量」拿掉
export function addAmount(list: Amount[], a: Amount): Amount[] {
  if (a.qty === null) {
    if (a.unit === '') return list.length ? list : [a]
    return list.some((x) => x.qty === null && x.unit === a.unit) ? list : [...list, a]
  }
  const rest = list.filter((x) => !(x.qty === null && x.unit === ''))
  const same = rest.find((x) => x.qty !== null && x.unit === a.unit)
  if (same) return rest.map((x) => (x === same ? { ...x, qty: x.qty! + a.qty! } : x))
  return [...rest, a]
}

export const amountsText = (list: Amount[]) =>
  list.map((a) => (a.qty === null ? a.unit || '适量' : `${qtyText(a.qty)}${a.unit ? ` ${a.unit}` : ''}`)).join(' · ')

// 编辑时打的数量「500 g · 2 只」：用 · , 、 分开，每段前面的数字是数量、后面是单位；没有数字的整段当单位
export function parseAmounts(text: string): Amount[] {
  return text
    .split(/[·,，、]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^([\d.\/½¼¾⅓⅔ ]*\d[\d.\/½¼¾⅓⅔]*|[½¼¾⅓⅔])\s*(.*)$/)
      const q = m ? parseQtyText(m[1]) : null
      return typeof q === 'number' ? { qty: q, unit: m![2].trim() } : { qty: null, unit: s }
    })
}

const key = (name: string) => name.trim().toLowerCase()

// 从几道菜生成：每道按「要的份数 ÷ 原本份数」换算，同名的放一起，记下哪几道菜要用
export function groceryFrom(sources: Source[]): GroceryItem[] {
  const out = new Map<string, GroceryItem>()
  for (const { recipe, servings } of sources) {
    const factor = servings / Math.max(recipe.servings, 1)
    for (const i of recipe.ingredients) {
      const name = i.name.trim()
      if (!name) continue
      const k = key(name)
      const g = out.get(k) ?? { name, amounts: [], category: '其他', note: '', price: null, checked: false, from: [], order: 0 }
      g.amounts = addAmount(g.amounts, { qty: i.qty === null ? null : i.qty * factor, unit: i.unit })
      if (!g.from.includes(recipe.name)) g.from = [...g.from, recipe.name]
      out.set(k, g)
    }
  }
  return [...out.values()]
}

// 合进一张清单：还没打勾、同名的把数量加上去；其他的变成新的一样（种类先猜）。返回要写的每一样
export function mergeInto(list: GroceryList, generated: GroceryItem[], newId: () => string): { id: string; item: GroceryItem }[] {
  const entries = Object.entries(list.items)
  let order = Math.max(0, ...entries.map(([, x]) => x.order))
  const out: { id: string; item: GroceryItem }[] = []
  for (const g of generated) {
    const hit = entries.find(([, x]) => !x.checked && key(x.name) === key(g.name))
    if (hit) {
      const [id, x] = hit
      let amounts = x.amounts
      for (const a of g.amounts) amounts = addAmount(amounts, a)
      const merged = { ...x, amounts, from: [...new Set([...x.from, ...g.from])] }
      hit[1] = merged
      out.push({ id, item: merged })
    } else {
      const item = { ...g, checked: false, category: guessCategory(g.name), order: ++order }
      const id = newId()
      entries.push([id, item])
      out.push({ id, item })
    }
  }
  return out
}

// 种类：按名字先猜（猜错可以改）。先看特例，再按「蛋奶豆制品 → 肉类海鲜 → 干货调料 → 蔬果」
export const CATEGORIES = ['蔬果', '肉类海鲜', '蛋奶豆制品', '干货调料', '其他']
const EXCEPT: [string, string][] = [['玉米', '蔬果'], ['面包', '其他'], ['椰浆', '干货调料']]
const WORDS: [string, string[]][] = [
  ['蛋奶豆制品', ['蛋', '奶', '芝士', '起司', '黄油', '牛油', '奶油', '豆腐', '豆浆', '腐竹']],
  ['肉类海鲜', ['肉', '鸡', '鸭', '猪', '牛', '羊', '排骨', '虾', '鱼', '蟹', '贝', '蛤', '鱿', '培根', '火腿', '香肠', 'chicken', 'beef', 'pork', 'fish']],
  ['干货调料', ['盐', '糖', '酱', '油', '醋', '粉', '米', '面', '胡椒', '咖喱', '料酒', '味精', '香料', '豆', '燕麦', '意粉', '蜜', '酒', 'salt', 'sugar', 'oil', 'flour', 'rice', 'sauce']],
  ['蔬果', ['菜', '番茄', '西红柿', '葱', '蒜', '姜', '土豆', '马铃薯', '萝卜', '椒', '菇', '瓜', '芽', '芹', '茄', '果', '柠檬', '蕉', '橙', '莓', '葡萄', '芒', '香菜', '薄荷', '西兰花', '花椰', '包菜', '生菜', '菠菜', 'tomato', 'onion', 'garlic']],
]
export function guessCategory(name: string) {
  const n = name.toLowerCase()
  const e = EXCEPT.find(([w]) => n.includes(w))
  if (e) return e[1]
  return WORDS.find(([, ws]) => ws.some((w) => n.includes(w)))?.[0] ?? '其他'
}

export type Shown = GroceryItem & { id: string }

// 按种类分组（固定顺序），每组按 order、名称；打勾的放最后一组「已买」
export function groupGrocery(items: Record<string, GroceryItem>): [string, Shown[]][] {
  const all = Object.entries(items).map(([id, x]) => ({ ...x, id }))
  const sort = (a: Shown, b: Shown) => a.order - b.order || a.name.localeCompare(b.name)
  const groups: [string, Shown[]][] = []
  for (const c of [...CATEGORIES, ...new Set(all.map((x) => x.category).filter((c) => !CATEGORIES.includes(c)))]) {
    const list = all.filter((x) => !x.checked && x.category === c).sort(sort)
    if (list.length) groups.push([c, list])
  }
  const got = all.filter((x) => x.checked).sort(sort)
  if (got.length) groups.push(['已买', got])
  return groups
}

// 估计总价（分）：还没买的加起来；全部买了就算全部
export function estimate(items: Record<string, GroceryItem>) {
  const all = Object.values(items)
  const left = all.filter((x) => !x.checked)
  return (left.length ? left : all).reduce((s, x) => s + (x.price ?? 0), 0)
}
