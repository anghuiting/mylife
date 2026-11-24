import { describe, expect, it } from 'vitest'
import type { DietSettings, FoodEntry, Meal, Recipe, WellDay } from '../types'
import { burned, daySummary, defaultSlot, dietToday, latestWeight, mealHints, met, recentPicks, searchPicks, builtinPicks, suggestedKcal, weeklyChange, weightProgress } from './diet'
import { FOODS } from './foods'

const s = (p: Partial<DietSettings> = {}): DietSettings => ({
  sex: 'f', birthYear: 1995, height: 162, activity: 'light', targetWeight: 55, pace: 0.5, kcal: null, addExercise: true, startWeight: 62, startDate: '2026-11-01', ...p,
})
const day = (p: Partial<WellDay>): WellDay => ({ mood: null, energy: null, stress: null, sleep: { bed: null, wake: null, quality: null }, exercise: [], symptoms: [], weight: null, note: '', ...p })
const food = (p: Partial<FoodEntry>): FoodEntry => ({ id: 'f', date: '2026-11-24', slot: 'lunch', name: '白饭', emoji: '🍚', qty: 1, serving: '1 碗', kcal: 240, ref: null, createdAt: 1, ...p })

describe('targets', () => {
  it('suggestedKcal: Mifflin-St Jeor × activity − pace, rounded to 10, at least 1,200', () => {
    expect(suggestedKcal(s(), 60, 2026)).toBe(1230)
    expect(suggestedKcal(s({ sex: 'm', birthYear: 1996, height: 175, activity: 'moderate' }), 80, 2026)).toBe(2160)
    expect(suggestedKcal(s({ birthYear: 1976, height: 150, activity: 'low', pace: 0.75 }), 45, 2026)).toBe(1200)
  })
  it('met and burned', () => {
    expect([met('跑步'), met('慢跑'), met('快走'), met('走路'), met('羽毛球'), met('HIIT'), met('其他')]).toEqual([9.8, 7, 4.3, 3.5, 5.5, 8, 4])
    expect([met('跑步机走路'), met('散步'), met('徒步'), met('乒乓球'), met('Jogging'), met('gym')]).toEqual([3.5, 3.5, 6, 4, 7, 5])
    expect(burned([{ id: 'a', kind: '跑步', minutes: 30, note: '' }, { id: 'b', kind: '快走', minutes: 30, note: '' }], 60)).toBe(423)
  })
  it('latestWeight: on or before the day', () => {
    const days = { '2026-11-20': day({ weight: 62 }), '2026-11-22': day({ weight: 61.5 }), '2026-11-23': day({}), '2026-11-25': day({ weight: 61 }) }
    expect(latestWeight(days, '2026-11-24')).toBe(61.5)
    expect(latestWeight(days, '2026-11-19')).toBeNull()
  })
})

describe('daySummary', () => {
  const days = { '2026-11-24': day({ weight: 60, exercise: [{ id: 'x', kind: '跑步', minutes: 30, note: '' }] }) }
  const foods = [food({ id: 'a', slot: 'dinner', kcal: 300, createdAt: 3 }), food({ id: 'b', slot: 'breakfast', kcal: 400, createdAt: 2 }), food({ id: 'c', kcal: 240 }), food({ id: 'o', date: '2026-11-23', kcal: 999 })]
  it('eaten, slots in order, burned, target and left', () => {
    const d = daySummary(foods, days, s(), '2026-11-24')
    expect(d.eaten).toBe(940)
    expect([...d.bySlot.keys()]).toEqual(['breakfast', 'lunch', 'dinner'])
    expect(d.burned).toBe(294)
    expect(d.target).toBe(1230)
    expect(d.left).toBe(1230 + 294 - 940)
  })
  it('without adding exercise, with own target, without settings', () => {
    expect(daySummary(foods, days, s({ addExercise: false }), '2026-11-24').left).toBe(1230 - 940)
    expect(daySummary(foods, days, s({ kcal: 1500 }), '2026-11-24').target).toBe(1500)
    expect(daySummary(foods, days, null, '2026-11-24')).toMatchObject({ eaten: 940, target: null, left: null })
    expect(daySummary(foods, {}, null, '2026-11-24').burned).toBeNull() // 不知道体重
  })
  it('dietToday', () => {
    expect(dietToday(foods, days, s(), '2026-11-24')).toBe('吃了 940 / 1,230 千卡')
    expect(dietToday(foods, days, null, '2026-11-24')).toBe('吃了 940 千卡')
    expect(dietToday([], days, null, '2026-11-24')).toBeNull()
  })
})

describe('weight', () => {
  it('weightProgress', () => {
    const p = weightProgress(s(), 59.2)
    expect(p.lost).toBeCloseTo(2.8)
    expect(p.toGo).toBeCloseTo(4.2)
    expect(p.pct).toBeCloseTo(0.4)
    expect(weightProgress(s(), 54).toGo).toBe(0)
    expect(weightProgress(s(), 63).pct).toBe(0)
  })
  it('weeklyChange needs two weights at least 7 days apart', () => {
    expect(weeklyChange([{ date: '2026-11-01', w: 62 }, { date: '2026-11-29', w: 59.6 }])).toBeCloseTo(-0.6)
    expect(weeklyChange([{ date: '2026-11-01', w: 62 }, { date: '2026-11-05', w: 61 }])).toBeNull()
    expect(weeklyChange([{ date: '2026-11-01', w: 62 }])).toBeNull()
  })
})

describe('picking food', () => {
  it('recentPicks: newest first, one per name, per-serving kcal, no meal entries', () => {
    const r = recentPicks([food({ id: 'a', name: '白饭', qty: 2, kcal: 480, createdAt: 1 }), food({ id: 'b', name: 'Roti Canai', kcal: 300, createdAt: 3 }), food({ id: 'c', name: '白饭', createdAt: 2 }), food({ id: 'm', name: '鸡汤', ref: 'meal:x', createdAt: 9 })])
    expect(r.map((p) => [p.name, p.kcal])).toEqual([['Roti Canai', 300], ['白饭', 240]])
  })
  it('searchPicks ignores case', () => {
    expect(searchPicks(builtinPicks(), 'roti').map((p) => p.name)).toEqual(['Roti Canai', 'Roti Telur', 'Roti Tissue'])
  })
  it('mealHints', () => {
    const recipe = (p: Partial<Recipe>) => ({ id: 'r', name: '番茄炒蛋', emoji: '🍅', servings: 1, kcal: 350, ...p }) as Recipe
    const meal = (p: Partial<Meal>) => ({ id: 'm', date: '2026-11-24', slot: 'dinner', recipeId: 'r', title: '', emoji: '', servings: 2, note: '', status: 'planned', cookedId: null, createdAt: 1, ...p }) as Meal
    const h = mealHints(
      [meal({ id: 'm1' }), meal({ id: 'm2', status: 'skipped' }), meal({ id: 'm3', recipeId: 'n' }), meal({ id: 'm4' }), meal({ id: 'm5', recipeId: null }), meal({ id: 'm6', date: '2026-11-25' })],
      [recipe({}), recipe({ id: 'n', kcal: null })],
      [food({ ref: 'meal:m4' })],
      '2026-11-24',
    )
    expect(h.map((x) => [x.meal.id, x.qty, x.kcal])).toEqual([['m1', 1, 350]]) // 每份 350，自己吃一份
  })
  it('defaultSlot', () => {
    expect(['08:00', '12:00', '18:00', '22:00'].map((t) => defaultSlot('2026-11-24', '2026-11-24', t))).toEqual(['breakfast', 'lunch', 'dinner', 'snack'])
    expect(defaultSlot('2026-11-23', '2026-11-24', '08:00')).toBe('dinner')
  })
  it('built-in table: unique names, positive kcal', () => {
    expect(new Set(FOODS.map(([n]) => n)).size).toBe(FOODS.length)
    expect(FOODS.every(([, , k]) => k > 0)).toBe(true)
    expect(FOODS.length).toBeGreaterThan(150)
  })
})
