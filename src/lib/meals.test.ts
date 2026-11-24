import { describe, expect, it } from 'vitest'
import type { GroceryItem, GroceryList, Ingredient, Meal, Recipe } from '../types'
import { addAmount, amountsText, parseAmounts, estimate, groceryFrom, groupGrocery, guessCategory, mealName, mealsByDay, mergeInto, weekDays, weekSources } from './meals'

const ing = (name: string, qty: number | null = null, unit = ''): Ingredient => ({ id: name, name, qty, unit, note: '', alt: '' })
const recipe = (p: Partial<Recipe>): Recipe => ({
  id: 'r', name: '番茄炒蛋', emoji: '🍅', photos: [], category: null, tags: [], servings: 1, prep: null, cook: null, difficulty: null,
  ingredients: [ing('番茄', 1, '个'), ing('鸡蛋', 2, '个'), ing('盐', null, '少许')], steps: [], equipment: '', note: '', source: '',
  status: 'try', rating: null, kcal: null, cooked: [], createdAt: 1, updatedAt: 1, ...p,
})
const meal = (p: Partial<Meal>): Meal => ({ id: 'm', date: '2026-11-24', slot: 'dinner', recipeId: 'r', title: '番茄炒蛋', emoji: '🍅', servings: 1, note: '', status: 'planned', cookedId: null, createdAt: 1, ...p })
const item = (p: Partial<GroceryItem>): GroceryItem => ({ name: 'x', amounts: [], category: '其他', note: '', price: null, checked: false, from: [], order: 0, ...p })

describe('meals', () => {
  it('weekDays: Monday to Sunday', () => {
    expect(weekDays('2026-11-26')).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'])
  })
  it('mealsByDay: slot order, then added order', () => {
    const m = mealsByDay([
      meal({ id: 'd', slot: 'dinner', createdAt: 1 }),
      meal({ id: 'b', slot: 'breakfast', createdAt: 5 }),
      meal({ id: 'd2', slot: 'dinner', createdAt: 0 }),
      meal({ id: 'x', date: '2026-12-01' }),
    ], '2026-11-23', '2026-11-29')
    expect(m.get('2026-11-24')!.map((x) => x.id)).toEqual(['b', 'd2', 'd'])
    expect(m.has('2026-12-01')).toBe(false)
  })
  it('mealName uses the recipe now, falls back to the copy', () => {
    const rs = new Map([['r', recipe({ name: '番茄炒蛋（改）', emoji: '🥚' })]])
    expect(mealName(meal({}), rs)).toEqual({ title: '番茄炒蛋（改）', emoji: '🥚' })
    expect(mealName(meal({ recipeId: 'gone' }), rs)).toEqual({ title: '番茄炒蛋', emoji: '🍅' })
  })
  it('weekSources: skipped and missing recipes left out, servings added up', () => {
    const rs = [recipe({}), recipe({ id: 's', name: '鸡汤' })]
    const s = weekSources([
      meal({ id: 'a', servings: 1 }), meal({ id: 'b', servings: 2, date: '2026-11-25' }),
      meal({ id: 'c', recipeId: 's', status: 'skipped' }), meal({ id: 'd', recipeId: 'gone' }), meal({ id: 'e', recipeId: null, title: '外面吃' }),
      meal({ id: 'f', date: '2026-12-01', servings: 5 }),
    ], rs, '2026-11-23', '2026-11-29')
    expect(s.map((x) => [x.recipe.id, x.servings])).toEqual([['r', 3]])
  })
})

describe('grocery', () => {
  it('addAmount', () => {
    expect(addAmount([{ qty: 1, unit: '个' }], { qty: 3, unit: '个' })).toEqual([{ qty: 4, unit: '个' }])
    expect(addAmount([{ qty: 500, unit: 'g' }], { qty: 2, unit: '只' })).toEqual([{ qty: 500, unit: 'g' }, { qty: 2, unit: '只' }])
    expect(addAmount([{ qty: null, unit: '' }], { qty: null, unit: '' })).toEqual([{ qty: null, unit: '' }])
    expect(addAmount([{ qty: 1, unit: '个' }], { qty: null, unit: '' })).toEqual([{ qty: 1, unit: '个' }])
    expect(addAmount([{ qty: null, unit: '' }], { qty: 2, unit: '个' })).toEqual([{ qty: 2, unit: '个' }])
    expect(addAmount([{ qty: null, unit: '少许' }], { qty: null, unit: '少许' })).toEqual([{ qty: null, unit: '少许' }])
    // 适量、少许和顺序无关；有数量就不写；单位不分大小写
    expect(addAmount([{ qty: null, unit: '' }], { qty: null, unit: '少许' })).toEqual([{ qty: null, unit: '少许' }])
    expect(addAmount([{ qty: null, unit: '少许' }], { qty: null, unit: '' })).toEqual([{ qty: null, unit: '少许' }])
    expect(addAmount([{ qty: null, unit: '少许' }], { qty: 2, unit: 'g' })).toEqual([{ qty: 2, unit: 'g' }])
    expect(addAmount([{ qty: 1, unit: 'Cup' }], { qty: 1, unit: 'cup' })).toEqual([{ qty: 2, unit: 'Cup' }])
    // 范围：上下限各自加
    expect(addAmount([{ qty: 4, max: 6, unit: '个' }], { qty: 2, unit: '个' })).toEqual([{ qty: 6, max: 8, unit: '个' }])
  })
  it('parseAmounts', () => {
    expect(parseAmounts('500 g · 2 只')).toEqual([{ qty: 500, unit: 'g' }, { qty: 2, unit: '只' }])
    expect(parseAmounts('1½杯')).toEqual([{ qty: 1.5, unit: '杯' }])
    expect(parseAmounts('适量')).toEqual([{ qty: null, unit: '' }])
    expect(parseAmounts('2-3个')).toEqual([{ qty: 2, max: 3, unit: '个' }])
    expect(parseAmounts('1,5 kg')).toEqual([{ qty: 1.5, unit: 'kg' }])
    expect(parseAmounts(amountsText([{ qty: 6, max: 9, unit: '个' }]))).toEqual([{ qty: 6, max: 9, unit: '个' }])
    expect(parseAmounts('')).toEqual([])
  })
  it('amountsText', () => {
    expect(amountsText([])).toBe('')
    expect(amountsText([{ qty: 500, unit: 'g' }, { qty: 2, unit: '只' }])).toBe('500 g · 2 只')
    expect(amountsText([{ qty: null, unit: '' }])).toBe('适量')
    expect(amountsText([{ qty: 1.5, unit: '杯' }])).toBe('1½ 杯')
    expect(amountsText([{ qty: 6, max: 9, unit: '个' }])).toBe('6-9 个')
  })
  it('groceryFrom scales servings, merges same names, notes where from', () => {
    const soup = recipe({ id: 's', name: '鸡汤', servings: 2, ingredients: [ing('番茄', 2, '个'), ing('鸡腿', 500, 'g'), ing('Salt', null, '')] })
    const g = groceryFrom([{ recipe: recipe({ ingredients: [ing(' 番茄 ', 1, '个'), ing('鸡腿', 2, '只'), ing('salt')] }), servings: 3 }, { recipe: soup, servings: 1 }])
    expect(g.map((x) => [x.name, amountsText(x.amounts), x.from])).toEqual([
      ['番茄', '4 个', ['番茄炒蛋', '鸡汤']],
      ['鸡腿', '6 只 · 250 g', ['番茄炒蛋', '鸡汤']],
      ['salt', '适量', ['番茄炒蛋', '鸡汤']],
    ])
  })
  it('groceryFrom scales ranges', () => {
    const a = recipe({ servings: 2, ingredients: [ing('鸡蛋', null, '2-3个')] })
    const b = recipe({ id: 'b', name: '蛋饼', servings: 2, ingredients: [ing('鸡蛋', null, '2-3个')] })
    expect(amountsText(groceryFrom([{ recipe: a, servings: 4 }, { recipe: b, servings: 2 }])[0].amounts)).toBe('6-9 个')
  })
  it('mergeInto: same name and not ticked merges; ticked stays apart', () => {
    const list = { id: 'l', name: '买菜', emoji: '🛒', items: { a: item({ name: '番茄', amounts: [{ qty: 1, unit: '个' }], from: ['沙拉'], order: 1 }), b: item({ name: '鸡蛋', amounts: [{ qty: 6, unit: '个' }], checked: true, order: 2 }) }, createdAt: 1, updatedAt: 1 } as GroceryList
    const r = mergeInto(list, [item({ name: '番茄', amounts: [{ qty: 2, unit: '个' }], from: ['番茄炒蛋'] }), item({ name: '鸡蛋', amounts: [{ qty: 2, unit: '个' }], from: ['番茄炒蛋'] })], () => 'new')
    expect(r).toEqual([
      { id: 'a', item: expect.objectContaining({ amounts: [{ qty: 3, unit: '个' }], from: ['沙拉', '番茄炒蛋'] }) },
      { id: 'new', item: expect.objectContaining({ name: '鸡蛋', checked: false, category: '蛋奶豆制品', order: 3 }) },
    ])
  })
  it('guessCategory', () => {
    expect(['鸡蛋', '牛奶', '豆腐', '鸡腿', '虾', '番茄酱', '酱油', '米', '玉米', '青葱', '番茄', '面包', '纸巾'].map(guessCategory)).toEqual([
      '蛋奶豆制品', '蛋奶豆制品', '蛋奶豆制品', '肉类海鲜', '肉类海鲜', '干货调料', '干货调料', '干货调料', '蔬果', '蔬果', '蔬果', '其他', '其他',
    ])
  })
  it('groupGrocery: category order, ticked last; estimate counts unticked prices', () => {
    const items = { a: item({ name: '番茄', category: '蔬果', order: 2 }), b: item({ name: '鸡腿', category: '肉类海鲜', order: 1, price: 1500 }), c: item({ name: '菜心', category: '蔬果', order: 1, price: 300 }), d: item({ name: '盐', category: '干货调料', checked: true, price: 200 }) }
    expect(groupGrocery(items).map(([g, list]) => [g, list.map((x) => x.id)])).toEqual([['蔬果', ['c', 'a']], ['肉类海鲜', ['b']], ['已买', ['d']]])
    expect(estimate(items)).toBe(1800)
    expect(estimate({ d: items.d })).toBe(200) // 全部买了就算全部
    expect(estimate({ a: items.a, d: items.d })).toBe(200) // 还没买的都没写价钱
  })
})
