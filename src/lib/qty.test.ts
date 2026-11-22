import { describe, expect, it } from 'vitest'
import { formatQty, mergeItems, scaleQty } from './qty'

describe('scaleQty', () => {
  it('按份数比例换算', () => {
    expect(scaleQty(200, 2, 1)).toBe(100)
    expect(scaleQty(1, 1, 3)).toBe(3)
  })
  it('保留两位小数', () => {
    expect(scaleQty(1, 3, 1)).toBe(0.33)
  })
  it('没写数量的保持为空', () => {
    expect(scaleQty(null, 2, 1)).toBeNull()
  })
})

describe('formatQty', () => {
  it('去掉多余的小数位', () => {
    expect(formatQty(2)).toBe('2')
    expect(formatQty(0.5)).toBe('0.5')
    expect(formatQty(null)).toBe('')
  })
})

describe('mergeItems', () => {
  it('名称和单位相同才相加，忽略大小写和空格', () => {
    const r = mergeItems([
      { name: '鸡蛋', qty: 2, unit: '个' },
      { name: ' 鸡蛋', qty: 1, unit: '个 ' },
      { name: 'Milk', qty: 100, unit: 'ml' },
      { name: 'milk', qty: 50, unit: 'ML' },
    ])
    expect(r).toEqual([
      { name: '鸡蛋', qty: 3, unit: '个' },
      { name: 'Milk', qty: 150, unit: 'ml' },
    ])
  })
  it('单位不同不合并', () => {
    const r = mergeItems([
      { name: '糖', qty: 1, unit: '汤匙' },
      { name: '糖', qty: 20, unit: 'g' },
    ])
    expect(r).toHaveLength(2)
  })
  it('一方没写数量时不合并，两方都没写时只留一项', () => {
    expect(mergeItems([
      { name: '盐', qty: null, unit: '' },
      { name: '盐', qty: 5, unit: '' },
    ])).toHaveLength(2)
    expect(mergeItems([
      { name: '盐', qty: null, unit: '' },
      { name: '盐', qty: null, unit: '' },
    ])).toHaveLength(1)
  })
  it('不修改传入的数据', () => {
    const a = { name: '鸡蛋', qty: 2, unit: '个' }
    mergeItems([a, { name: '鸡蛋', qty: 1, unit: '个' }])
    expect(a.qty).toBe(2)
  })
})
