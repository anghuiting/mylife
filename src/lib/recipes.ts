import type { Difficulty, Ingredient, Recipe, RecipeStatus } from '../types'
import { daysBetween } from './dates'

export const STATUSES: [RecipeStatus, string][] = [['try', '想试'], ['tried', '试过'], ['fav', '最爱']]
export const DIFFICULTIES: [Difficulty, string][] = [['easy', '简单'], ['medium', '中等'], ['hard', '难']]
export const DEFAULT_CATEGORIES = ['早餐', '午餐', '晚餐', '甜点', '点心', '饮料']
export const DEFAULT_TAGS = ['快手菜', '一锅煮', '备餐', '健康', '暖心']

// 分类和标签不另存设定：预设的加上食谱里用过的
const withUsed = (defaults: string[], used: string[]) => [...new Set([...defaults, ...used])]
export const categoriesOf = (list: Recipe[]) => withUsed(DEFAULT_CATEGORIES, list.flatMap((r) => (r.category ? [r.category] : [])))
export const tagsOf = (list: Recipe[]) => withUsed(DEFAULT_TAGS, list.flatMap((r) => r.tags))

export const blankRecipe = (): Recipe => ({
  id: '', name: '', emoji: '🍳', photos: [], category: null, tags: [], servings: 1, prep: null, cook: null, difficulty: null,
  ingredients: [], steps: [], equipment: '', note: '', source: '', status: 'try', rating: null, kcal: null, cooked: [], createdAt: 0, updatedAt: 0,
})

export const totalTime = (r: Recipe) => (r.prep ?? 0) + (r.cook ?? 0)

// ---------- 份数和数量 ----------

// 换成另一个份数时的数量（原本的不改）；原本份数是 0 或空的当 1
export const scaleQty = (qty: number | null, from: number, to: number) => (qty === null ? null : (qty * to) / (from > 0 ? from : 1))

const FRACTIONS: [number, string][] = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']]

// 数量写给人看：整数照写；常见的分数用 ½ ⅓ ¼ 这些；其他最多两位小数
export function qtyText(n: number) {
  const whole = Math.floor(n + 1e-9)
  const frac = n - whole
  if (n > 0 && n < 0.005) return '<0.01'
  if (frac < 0.005) return String(whole)
  const f = FRACTIONS.find(([v]) => Math.abs(frac - v) < 0.01)
  if (f) return `${whole || ''}${f[1]}`
  return String(Math.round(n * 100) / 100)
}

// 单位里的范围（贴上「鸡蛋 2-3 个」时存成单位「2-3个」）：拆成上下限和真正的单位
export function rangeOf(unit: string): { lo: number; hi: number; unit: string } | null {
  const m = unit.match(/^(\d+(?:\.\d+)?)\s*[-~～到至]\s*(\d+(?:\.\d+)?)\s*(.*)$/)
  return m ? { lo: Number(m[1]), hi: Number(m[2]), unit: m[3].trim() } : null
}

// 一样食材的份量（factor = 看的份数 ÷ 原本份数）：没有数量的写单位（例如「少许」），连单位都没有写「适量」；范围两头都换算
export function amountText(i: Ingredient, factor: number) {
  if (i.qty === null) {
    const r = rangeOf(i.unit)
    return r ? `${qtyText(r.lo * factor)}-${qtyText(r.hi * factor)}${r.unit ? ` ${r.unit}` : ''}` : i.unit || '适量'
  }
  return `${qtyText(i.qty * factor)}${i.unit ? ` ${i.unit}` : ''}`
}

// ---------- 贴上文字 ----------

const FRAC = '½¼¾⅓⅔'
// 数量：1/2、1 1/2、1½、1 ½、1.5、½
const QTY = String.raw`(\d+(?:\.\d+)?\s*\/\s*\d+|\d+\s+\d+\s*\/\s*\d+|\d+(?:\.\d+)?\s*[${FRAC}]|\d+(?:\.\d+)?|[${FRAC}])`
// 名称要以不是数字、符号的字结尾（「200克面粉」不会被读成名称「2」）
const NAME = String.raw`(.*?[^\d\s.,\/:：\-~～])`
const TAIL = String.raw`\s*([^\s\d（(]*)\s*(?:[（(]([^)）]*)[)）])?\s*$`
const INGREDIENT = new RegExp(String.raw`^${NAME}[\s:：]*${QTY}${TAIL}`)
// 数量是范围（2-3 个）：不换算，整段当单位
const RANGE = new RegExp(String.raw`^${NAME}[\s:：]*(\d+(?:\.\d+)?\s*[-~～到至]\s*\d+(?:\.\d+)?)${TAIL}`)
// 数量写在前面（2个鸡蛋、200克面粉、2 tbsp soy sauce）
const UNITS = '汤匙|茶匙|大匙|小匙|毫升|公斤|千克|公克|ml|kg|g|l|tbsp|tsp|cups?|oz|lb|个|根|片|颗|粒|块|条|瓣|杯|克|斤|两|勺|把|只|包|罐|碗|盒|袋|张|滴'
const QTY_FIRST = new RegExp(String.raw`^${QTY}\s*(?:(${UNITS})\s*)?([^\d\s].*)$`, 'i')
// 编号（1. 1、 1) (1) 步骤1 Step 1）；「1.5」这种小数不算
const NUMBERED = /^(?:\d+\s*[.、)）](?!\d)|[（(]\d+[)）]|(?:步骤|step)\s*\d+)/i
const BULLET = /^(?:[-•·*]\s*|\d+\s*[.、)）](?!\d)\s*|[（(]\d+[)）]\s*|(?:步骤|step)\s*\d+\s*[:：.、]?\s*)/i
// 标题行：可以有【】[]、「所需」、括号说明（「材料（2人份）」）；冒号后面的字算内容
const head = (words: string) => new RegExp(String.raw`^[【\[〔]?\s*(?:所需)?(?:${words})\s*(?:[（(][^)）]*[)）])?\s*[】\]〕]?\s*(?:[:：]\s*(.*))?$`, 'i')
const INGREDIENTS_HEAD = head('材料|食材|用料|配料|主料|辅料|调料|调味料|原料|ingredients?')
const STEPS_HEAD = head('做法步骤|制作步骤|制作方法|烹饪步骤|做法|步骤|作法|方法|instructions?|directions?|method|steps?')

function parseQty(s: string) {
  const t = s.trim()
  const mixed = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/)
  if (mixed) return Number(mixed[3]) ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]) : null
  if (t.includes('/')) {
    const [a, b] = t.split('/').map((x) => Number(x.trim()))
    return b ? a / b : null
  }
  const f = FRACTIONS.find(([, sym]) => t.endsWith(sym))
  return f ? Number(t.slice(0, -1).trim() || 0) + f[0] : Number(t)
}

// 编辑时打的数量：空的是 null（适量），看不懂是 'invalid'
export function parseQtyText(s: string): number | null | 'invalid' {
  const t = s.trim()
  if (!t) return null
  if (!new RegExp(`^${QTY}$`).test(t)) return 'invalid'
  const q = parseQty(t)
  return q !== null && Number.isFinite(q) ? q : 'invalid'
}

let seq = 0
const ingredientId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`

// 全形数字、标点换成半形，连续空白变成一个空格
const normalize = (l: string) =>
  l.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/．/g, '.').replace(/／/g, '/').replace(/[\s　]+/g, ' ').trim()

// 一行食材：「名称 数量单位（备注）」「名称：数量」「数量单位名称」「名称 2-3 个」；
// 名称后面没有数字就把后面的字当单位（「盐 少许」）；看不懂的整行当名称，不会丢字
export function parseIngredient(raw: string): Ingredient {
  const line = normalize(raw)
  const base = { id: ingredientId(), qty: null, unit: '', note: '', alt: '' }
  const clean = (name: string) => name.replace(/[\s:：]+$/, '').trim()
  if (line.length > 200) return { ...base, name: line } // 太长的不拆（也免得算很久）
  const m = line.match(INGREDIENT)
  if (m) {
    const qty = parseQty(m[2])
    if (qty !== null && Number.isFinite(qty)) return { ...base, name: clean(m[1]), qty, unit: m[3], note: (m[4] ?? '').trim() }
  }
  const r = line.match(RANGE)
  if (r) return { ...base, name: clean(r[1]), unit: r[2].replace(/\s/g, '') + r[3], note: (r[4] ?? '').trim() }
  const q = line.match(QTY_FIRST)
  if (q) {
    const qty = parseQty(q[1])
    if (qty !== null && Number.isFinite(qty)) return { ...base, name: q[3].trim(), qty, unit: q[2] ?? '' }
  }
  const parts = line.split(' ')
  if (parts.length >= 2 && !/\d/.test(parts[0])) return { ...base, name: clean(parts[0]), unit: parts.slice(1).join(' ') }
  return { ...base, name: line }
}

// 整段文字分成菜名、食材、步骤；第一个标题前面的说明放进备注。只是先填好，用户检查再存
export function parseRecipeText(text: string): { name: string; ingredients: Ingredient[]; steps: string[]; note: string } {
  const lines = text.split(/\r\n|\r|\n/).map(normalize).filter(Boolean)
  const hasHeads = lines.some((l) => INGREDIENTS_HEAD.test(l) || STEPS_HEAD.test(l))
  let name = ''
  let mode: 'none' | 'ingredients' | 'steps' = 'none'
  const ings: string[] = []
  const steps: string[] = []
  const notes: string[] = []
  lines.forEach((line, n) => {
    const ih = line.match(INGREDIENTS_HEAD)
    const sh = ih ? null : line.match(STEPS_HEAD)
    if (ih || sh) {
      mode = ih ? 'ingredients' : 'steps'
      const rest = ((ih ?? sh)![1] ?? '').replace(BULLET, '').trim()
      if (rest) (mode === 'ingredients' ? ings : steps).push(rest)
      return
    }
    const clean = line.replace(BULLET, '').trim()
    if (!clean) return
    if (mode === 'none' && n === 0) name = clean
    else if (mode === 'steps') steps.push(clean)
    else if (mode === 'ingredients') ings.push(clean)
    else if (hasHeads) notes.push(line)
    else (NUMBERED.test(line) ? steps : ings).push(clean)
  })
  return { name, ingredients: ings.map(parseIngredient), steps, note: notes.join('\n') }
}

// ---------- 找 ----------

// 用剩下的食材找：名称互相包含就算用到；至少用到一样才列，用到多的在前、再按缺的少的
export function leftovers(list: Recipe[], have: string[]) {
  const h = have.map((x) => x.trim()).filter(Boolean)
  return list
    .map((recipe) => {
      const used: string[] = []
      const missing: string[] = []
      for (const i of recipe.ingredients) (h.some((x) => i.name.includes(x) || x.includes(i.name)) ? used : missing).push(i.name)
      return { recipe, used, missing }
    })
    .filter((x) => x.used.length)
    .sort((a, b) => b.used.length - a.used.length || a.missing.length - b.missing.length)
}

export function searchRecipes(list: Recipe[], q: string) {
  const t = q.trim().toLowerCase()
  if (!t) return list
  return list.filter((r) => [r.name, r.category ?? '', r.note, ...r.tags, ...r.ingredients.map((i) => i.name)].some((s) => s.toLowerCase().includes(t)))
}

// 筛选：all / fav（最爱）/ try（想试）/ 分类名称
export function filterRecipes(list: Recipe[], f: string) {
  if (f === 'all') return list
  if (f === 'fav' || f === 'try') return list.filter((r) => r.status === f)
  return list.filter((r) => r.category === f)
}

export const pickRandom = (list: Recipe[], rnd = Math.random) => (list.length ? list[Math.min(Math.floor(rnd() * list.length), list.length - 1)] : null)

// 首页格子：几道，加上次煮了什么（没煮过写最爱几道）
export function homeRecipeText(list: Recipe[], today: string) {
  if (!list.length) return '存下第一道食谱'
  let last: { name: string; date: string } | null = null
  for (const r of list) for (const c of r.cooked) if (!last || c.date > last.date) last = { name: r.name, date: c.date }
  if (last) {
    const n = daysBetween(last.date, today)
    return `共 ${list.length} 道 · 上次煮：${last.name}（${n <= 0 ? '今天' : n === 1 ? '昨天' : `${n} 天前`}）`
  }
  const fav = list.filter((r) => r.status === 'fav').length
  return `共 ${list.length} 道${fav ? ` · 最爱 ${fav}` : ''}`
}
