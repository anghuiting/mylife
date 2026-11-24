import { describe, expect, it } from 'vitest'
import type { Ingredient, Recipe } from '../types'
import { amountText, filterRecipes, parseQtyText, homeRecipeText, leftovers, parseRecipeText, pickRandom, qtyText, scaleQty, searchRecipes } from './recipes'

const ing = (name: string, qty: number | null = null, unit = ''): Ingredient => ({ id: name, name, qty, unit, note: '', alt: '' })
const recipe = (p: Partial<Recipe>): Recipe => ({
  id: 'r', name: '番茄炒蛋', emoji: '🍅', photos: [], category: '晚餐', tags: ['快手菜'], servings: 1, prep: 5, cook: 10, difficulty: 'easy',
  ingredients: [ing('鸡蛋', 2, '个'), ing('番茄', 1, '个'), ing('盐', null, '少许')], steps: ['打蛋'], equipment: '', note: '', source: '',
  status: 'try', rating: null, kcal: null, cooked: [], createdAt: 1, updatedAt: 1, ...p,
})

describe('amounts', () => {
  it('scaleQty', () => {
    expect(scaleQty(2, 1, 3)).toBe(6)
    expect(scaleQty(3, 2, 1)).toBe(1.5)
    expect(scaleQty(null, 1, 2)).toBeNull()
    expect(scaleQty(2, 0, 2)).toBe(4) // 原本份数是 0 当 1
  })
  it('qtyText', () => {
    expect(qtyText(2)).toBe('2')
    expect(qtyText(0.5)).toBe('½')
    expect(qtyText(1.5)).toBe('1½')
    expect(qtyText(1 / 3)).toBe('⅓')
    expect(qtyText(2 / 3)).toBe('⅔')
    expect(qtyText(0.75)).toBe('¾')
    expect(qtyText(0.15)).toBe('0.15')
    expect(qtyText(2.125)).toBe('2.13')
  })
  it('parseQtyText', () => {
    expect(parseQtyText('')).toBeNull()
    expect(parseQtyText(' 2 ')).toBe(2)
    expect(parseQtyText('1/2')).toBe(0.5)
    expect(parseQtyText('1½')).toBe(1.5)
    expect(parseQtyText('两')).toBe('invalid')
    expect(parseQtyText('2-3')).toBe('invalid')
  })
  it('amountText', () => {
    expect(amountText(ing('鸡蛋', 2, '个'), 2)).toBe('4 个')
    expect(amountText(ing('面粉', 150, 'g'), 0.5)).toBe('75 g')
    expect(amountText(ing('盐', null, '少许'), 2)).toBe('少许')
    expect(amountText(ing('胡椒'), 1)).toBe('适量')
    expect(amountText(ing('柠檬', 1), 0.5)).toBe('½')
  })
})

describe('parseRecipeText', () => {
  it('headings', () => {
    const r = parseRecipeText('葱花煎蛋\n材料：\n鸡蛋 2个\n青葱 1根\n盐 少许\n做法：\n1. 鸡蛋打散加盐\n2. 青葱切碎拌进去\n3、平底锅煎到两面金黄')
    expect(r.name).toBe('葱花煎蛋')
    expect(r.ingredients.map((i) => [i.name, i.qty, i.unit])).toEqual([['鸡蛋', 2, '个'], ['青葱', 1, '根'], ['盐', null, '少许']])
    expect(r.steps).toEqual(['鸡蛋打散加盐', '青葱切碎拌进去', '平底锅煎到两面金黄'])
  })
  it('content on the heading line, notes, fractions, full-width space, bullets', () => {
    const r = parseRecipeText('食材：番茄 2 个（切块）\n- 糖　1/2 茶匙\n• 牛奶 ½ 杯\n* 面粉 1.5杯\n步骤：先切番茄\n(2) 再炒')
    expect(r.name).toBe('')
    expect(r.ingredients.map((i) => [i.name, i.qty, i.unit, i.note])).toEqual([
      ['番茄', 2, '个', '切块'], ['糖', 0.5, '茶匙', ''], ['牛奶', 0.5, '杯', ''], ['面粉', 1.5, '杯', ''],
    ])
    expect(r.steps).toEqual(['先切番茄', '再炒'])
  })
  it('no headings: numbered lines are steps, the rest ingredients', () => {
    const r = parseRecipeText('炒青菜\n菜心 1把\n蒜头 3瓣\n1. 蒜头爆香\n2. 下菜心炒')
    expect(r.name).toBe('炒青菜')
    expect(r.ingredients.map((i) => i.name)).toEqual(['菜心', '蒜头'])
    expect(r.steps).toEqual(['蒜头爆香', '下菜心炒'])
  })
  it('lines it cannot read keep their words', () => {
    const r = parseRecipeText('材料\n2 个鸡蛋\n一点点酱油')
    expect(r.ingredients.map((i) => [i.name, i.qty, i.unit])).toEqual([['2 个鸡蛋', null, ''], ['一点点酱油', null, '']])
  })
})

describe('finding', () => {
  const list = [
    recipe({ id: 'a', name: '番茄炒蛋' }),
    recipe({ id: 'b', name: '葱花煎蛋', category: '早餐', ingredients: [ing('鸡蛋', 2, '个'), ing('青葱', 1, '根')], status: 'fav' }),
    recipe({ id: 'c', name: '咖喱面', ingredients: [ing('面', 1, '包'), ing('咖喱', 1, '汤匙'), ing('蛋', 1, '个'), ing('洋葱', 1, '个')] }),
    recipe({ id: 'd', name: '白饭', ingredients: [ing('米', 1, '杯')] }),
  ]
  it('leftovers: either name contains the other; most used first, then fewest missing; unused left out', () => {
    const r = leftovers(list, ['蛋', '葱'])
    expect(r.map((x) => [x.recipe.id, x.used, x.missing])).toEqual([
      ['b', ['鸡蛋', '青葱'], []],
      ['c', ['蛋', '洋葱'], ['面', '咖喱']],
      ['a', ['鸡蛋'], ['番茄', '盐']],
    ])
  })
  it('searchRecipes by name, ingredient, tag, category', () => {
    expect(searchRecipes(list, '咖喱').map((r) => r.id)).toEqual(['c'])
    expect(searchRecipes(list, '青葱').map((r) => r.id)).toEqual(['b'])
    expect(searchRecipes(list, '早餐').map((r) => r.id)).toEqual(['b'])
    expect(searchRecipes(list, '快手').map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(searchRecipes(list, ' ').length).toBe(4)
  })
  it('filterRecipes', () => {
    expect(filterRecipes(list, 'fav').map((r) => r.id)).toEqual(['b'])
    expect(filterRecipes(list, 'try').map((r) => r.id)).toEqual(['a', 'c', 'd'])
    expect(filterRecipes(list, '早餐').map((r) => r.id)).toEqual(['b'])
    expect(filterRecipes(list, 'all')).toHaveLength(4)
  })
  it('pickRandom', () => {
    expect(pickRandom(list, () => 0.99)?.id).toBe('d')
    expect(pickRandom(list, () => 0)?.id).toBe('a')
    expect(pickRandom([], () => 0.5)).toBeNull()
  })
})

describe('homeRecipeText', () => {
  it('last cooked, favourites, none', () => {
    const cooked = [{ id: 'k', date: '2026-11-21', rating: 4, note: '', entryId: null }]
    expect(homeRecipeText([recipe({}), recipe({ id: 'b', name: '咖喱面', cooked })], '2026-11-24')).toBe('共 2 道 · 上次煮：咖喱面（3 天前）')
    expect(homeRecipeText([recipe({ status: 'fav' }), recipe({ id: 'b' })], '2026-11-24')).toBe('共 2 道 · 最爱 1')
    expect(homeRecipeText([recipe({ cooked: [{ ...cooked[0], date: '2026-11-24' }] })], '2026-11-24')).toBe('共 1 道 · 上次煮：番茄炒蛋（今天）')
    expect(homeRecipeText([], '2026-11-24')).toBe('存下第一道食谱')
  })
})
