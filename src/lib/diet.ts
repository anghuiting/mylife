import type { DietSettings, Exercise, FoodEntry, Meal, MealSlot, MyFood, Recipe, WellDay } from '../types'
import { addDays, daysBetween, minutesOf } from './dates'
import { FOODS } from './foods'
import { SLOTS } from './meals'

export const ACTIVITY: [DietSettings['activity'], string, number][] = [['low', '很少动', 1.2], ['light', '轻度', 1.375], ['moderate', '中度', 1.55], ['high', '很活跃', 1.725]]
export const PACES = [0.25, 0.5, 0.75]
const KCAL_PER_KG = 7700
const FLOOR = 1200

export const kcalText = (n: number) => Math.round(n).toLocaleString('en-US')

// 基础消耗（Mifflin-St Jeor）
export const bmr = (sex: DietSettings['sex'], weight: number, height: number, age: number) => 10 * weight + 6.25 * height - 5 * age + (sex === 'm' ? 5 : -161)

// 建议每天吃多少：基础消耗 × 活动量 − 每周想减的份量；四舍五入到 10，最少 1,200
export function suggestedKcal(s: Pick<DietSettings, 'sex' | 'birthYear' | 'height' | 'activity' | 'pace'>, weight: number, year: number) {
  const factor = ACTIVITY.find(([a]) => a === s.activity)?.[2] ?? 1.2
  const k = bmr(s.sex, weight, s.height, year - s.birthYear) * factor - (s.pace * KCAL_PER_KG) / 7
  return Math.max(FLOOR, Math.round(k / 10) * 10)
}

// 每天目标：自己填了用自己的，不然用建议的
export const dailyTarget = (s: DietSettings, weight: number, year: number) => s.kcal ?? suggestedKcal(s, weight, year)

// 运动消耗：MET × 体重 × 小时；种类按名称里的字找（具体的在前），找不到用 4
// 「走」排在「跑」前面：「跑步机走路」算走路
const METS: [string, number][] = [
  ['跳绳', 11], ['慢跑', 7], ['快走', 4.3], ['徒步', 6], ['散步', 3.5], ['步行', 3.5], ['走', 3.5], ['跑', 9.8], ['骑', 7.5], ['单车', 7.5], ['脚车', 7.5],
  ['游泳', 8], ['瑜伽', 2.5], ['普拉提', 3], ['重训', 5], ['健身', 5], ['力量', 5], ['舞', 5], ['羽毛球', 5.5], ['乒乓', 4], ['篮球', 6.5],
  ['足球', 7], ['网球', 7.3], ['球', 6], ['爬山', 6.5], ['登山', 6.5], ['hiit', 8], ['拉伸', 2.3], ['伸展', 2.3],
  ['walk', 3.5], ['jog', 7], ['run', 9.8], ['cycl', 7.5], ['bike', 7.5], ['swim', 8], ['yoga', 2.5], ['gym', 5], ['badminton', 5.5], ['danc', 5],
]
export const met = (kind: string) => METS.find(([w]) => kind.toLowerCase().includes(w))?.[1] ?? 4
export const burned = (exercise: Exercise[], weight: number) => Math.round(exercise.reduce((s, x) => s + (met(x.kind) * weight * x.minutes) / 60, 0))

// 那天以前（含那天）最近一次记的体重
export function latestWeight(days: Record<string, WellDay>, date: string): number | null {
  let best: [string, number] | null = null
  for (const [d, day] of Object.entries(days)) if (d <= date && day.weight !== null && (!best || d > best[0])) best = [d, day.weight]
  return best?.[1] ?? null
}

export type DaySummary = { eaten: number; bySlot: Map<MealSlot, FoodEntry[]>; burned: number | null; target: number | null; left: number | null }

// 一天的数字：吃了、按餐别分、运动消耗（不知道体重是 null）、目标、还可以吃（负的是多吃了）
export function daySummary(foods: FoodEntry[], days: Record<string, WellDay>, s: DietSettings | null | undefined, date: string): DaySummary {
  const today = foods.filter((f) => f.date === date).sort((a, b) => a.createdAt - b.createdAt)
  const bySlot = new Map<MealSlot, FoodEntry[]>()
  for (const [slot] of SLOTS) {
    const list = today.filter((f) => f.slot === slot)
    if (list.length) bySlot.set(slot, list)
  }
  const eaten = today.reduce((x, f) => x + f.kcal, 0)
  const weight = latestWeight(days, date) ?? s?.startWeight ?? null
  const used = weight !== null ? burned(days[date]?.exercise ?? [], weight) : null
  const target = s && weight !== null ? dailyTarget(s, weight, Number(date.slice(0, 4))) : null
  const left = target === null ? null : target + (s!.addExercise ? (used ?? 0) : 0) - eaten
  return { eaten, bySlot, burned: used, target, left }
}

// 体重进度：减掉了、还差、百分比（0–1）
export function weightProgress(s: DietSettings, current: number) {
  const lost = s.startWeight - current
  const toGo = Math.max(current - s.targetWeight, 0)
  const span = s.startWeight - s.targetWeight
  return { lost, toGo, pct: span > 0 ? Math.min(Math.max(lost / span, 0), 1) : current <= s.targetWeight ? 1 : 0 }
}

// 最近 n 天有记的体重（从早到晚）
export function weightSeries(days: Record<string, WellDay>, today: string, n = 30) {
  const from = addDays(today, -(n - 1))
  return Object.entries(days)
    .filter(([d, x]) => d >= from && d <= today && x.weight !== null)
    .map(([date, x]) => ({ date, w: x.weight! }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// 每周变化（负的是减）：第一次和最后一次相隔至少 7 天才算
export function weeklyChange(series: { date: string; w: number }[]) {
  if (series.length < 2) return null
  const a = series[0]
  const b = series[series.length - 1]
  const d = daysBetween(a.date, b.date)
  return d >= 7 ? ((b.w - a.w) / d) * 7 : null
}

// ---------- 找吃的 ----------

export type FoodPick = { key: string; name: string; emoji: string; kcal: number; serving: string; ref: string | null }

export const builtinPicks = (): FoodPick[] => FOODS.map(([name, emoji, kcal, serving]) => ({ key: `b:${name}`, name, emoji, kcal, serving, ref: null }))
export const minePicks = (mine: MyFood[]): FoodPick[] => mine.map((f) => ({ key: `m:${f.id}`, name: f.name, emoji: f.emoji, kcal: f.kcal, serving: f.serving, ref: `mine:${f.id}` }))
export const recipePicks = (recipes: Recipe[]): FoodPick[] =>
  recipes.filter((r) => r.kcal !== null).map((r) => ({ key: `r:${r.id}`, name: r.name, emoji: r.emoji, kcal: r.kcal!, serving: '1 份', ref: `recipe:${r.id}` }))

// 最近吃过：最新的在前，同名的留一个，最多 n 个；一份的千卡用当时记的换回来
export function recentPicks(foods: FoodEntry[], n = 12): FoodPick[] {
  const seen = new Set<string>()
  const out: FoodPick[] = []
  for (const f of [...foods].sort((a, b) => b.createdAt - a.createdAt)) {
    if (seen.has(f.name) || f.ref?.startsWith('meal:')) continue
    seen.add(f.name)
    out.push({ key: `f:${f.id}`, name: f.name, emoji: f.emoji, kcal: Math.round(f.kcal / (f.qty || 1)), serving: f.serving, ref: f.ref })
    if (out.length >= n) break
  }
  return out
}

export function searchPicks(all: FoodPick[], q: string) {
  const t = q.trim().toLowerCase()
  return t ? all.filter((p) => p.name.toLowerCase().includes(t)) : all
}

// 那天的餐单里可以直接加的：有食谱、填了卡路里、没跳过、还没加过。
// 食谱的卡路里是「每份」，记的是自己吃的一份（餐单的几人份是煮多少，不是自己吃多少）
export function mealHints(meals: Meal[], recipes: Recipe[], foods: FoodEntry[], date: string) {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const added = new Set(foods.filter((f) => f.date === date && f.ref?.startsWith('meal:')).map((f) => f.ref!.slice(5)))
  return meals
    .filter((m) => m.date === date && m.status !== 'skipped' && !added.has(m.id))
    .flatMap((meal) => {
      const recipe = meal.recipeId ? byId.get(meal.recipeId) : undefined
      if (!recipe || recipe.kcal === null) return []
      return [{ meal, recipe, qty: 1, kcal: recipe.kcal }]
    })
}

// 预设餐别：看今天时按现在几点，别的日子用晚餐
export function defaultSlot(date: string, today: string, now: string): MealSlot {
  if (date !== today) return 'dinner'
  const m = minutesOf(now)
  return m < 630 ? 'breakfast' : m < 900 ? 'lunch' : m < 1260 ? 'dinner' : 'snack'
}

// 首页「今天」的饮食一行
export function dietToday(foods: FoodEntry[], days: Record<string, WellDay>, s: DietSettings | null | undefined, today: string): string | null {
  const d = daySummary(foods, days, s, today)
  if (!d.eaten && !s) return null
  return d.target !== null ? `吃了 ${kcalText(d.eaten)} / ${kcalText(d.target)} 千卡` : `吃了 ${kcalText(d.eaten)} 千卡`
}
