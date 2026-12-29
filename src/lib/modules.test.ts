import { describe, expect, it } from 'vitest'
import { MODULES, moveModule, orderedModules, tileLook, wideTiles } from './modules'

const ids = (list: { id: string }[]) => list.map((m) => m.id)
const DEFAULT = ids(MODULES)

it('没有存过、存的不是清单：用原本的顺序', () => {
  expect(ids(orderedModules(undefined))).toEqual(DEFAULT)
  expect(ids(orderedModules('x'))).toEqual(DEFAULT)
  expect(ids(orderedModules([]))).toEqual(DEFAULT)
})

it('照存的顺序；没存到的（以后新加的）按原本的顺序排在后面；认不得的、重复的拿掉', () => {
  const list = ids(orderedModules(['recipes', 'nope', 'tasks', 'recipes', 'journal']))
  expect(list.slice(0, 3)).toEqual(['recipes', 'tasks', 'journal'])
  expect(list).toHaveLength(MODULES.length)
  expect(new Set(list).size).toBe(MODULES.length)
  expect(list.slice(3)).toEqual(DEFAULT.filter((m) => !['recipes', 'tasks', 'journal'].includes(m)))
})

it('上移、下移；第一个不能再上、最后一个不能再下', () => {
  expect(moveModule(DEFAULT as never, 'tasks', -1).slice(0, 2)).toEqual(['tasks', 'goals'])
  expect(moveModule(DEFAULT as never, 'goals', 1).slice(0, 2)).toEqual(['tasks', 'goals'])
  expect(moveModule(DEFAULT as never, 'goals', -1)).toEqual(DEFAULT)
  expect(moveModule(DEFAULT as never, 'recipes', 1)).toEqual(DEFAULT)
})

it('首页格子：第一个占整行；剩下单数时最后一个也占整行', () => {
  expect(wideTiles(9)).toEqual([0])
  expect(wideTiles(8)).toEqual([0, 7])
  expect(wideTiles(2)).toEqual([0, 1])
  expect(wideTiles(1)).toEqual([0])
})

describe('tileLook：首页模块格子的颜色', () => {
  it('第一格是渐变，字用主色上的字色，不设 style（style.background 会把渐变盖掉）', () => {
    const t = tileLook(0)
    expect(t.className).toContain('bg-grad')
    expect(t.className).toContain('text-on-lav')
    expect(t.style).toBeUndefined()
  })
  it('其他格只设底色（缤纷主题轮流五种，其他主题是卡片色）', () => {
    expect(tileLook(1)).toEqual({ className: '', style: { backgroundColor: 'var(--color-tile-1, var(--color-paper))' } })
    expect(tileLook(6).style).toEqual({ backgroundColor: 'var(--color-tile-1, var(--color-paper))' })
  })
})
