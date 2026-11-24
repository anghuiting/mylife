import { describe, expect, it } from 'vitest'
import { changes, DELETE, editFields, live, liveEntries, monthSave, nest } from './sync'

describe('changes', () => {
  it('只留改过的最上层栏位，不管栏位顺序', () => {
    expect(changes({ a: 1, b: { x: 1, y: 2 } }, { b: { y: 2, x: 1 }, a: 2 })).toEqual({ a: 2 })
  })
  it('里面的内容不同也算改过；拿掉的栏位是 undefined；没改返回空', () => {
    expect(changes({ a: [1, 2], b: 1 } as { a: number[]; b?: number }, { a: [1, 3] })).toEqual({ a: [1, 3], b: undefined })
    expect(changes({ a: 1 }, { a: 1 })).toEqual({})
  })
})

describe('live / liveEntries', () => {
  it('跳过有 deletedAt 的，和没有 createdAt 的残缺资料', () => {
    expect(live([{ id: 'a', createdAt: 1 }, { id: 'b', createdAt: 1, deletedAt: 5 }, { id: 'c', note: '只有改的栏位' }])).toEqual([{ id: 'a', createdAt: 1 }])
  })
  it('每月一份的跳过有删除记号的记录，和没有 date 的残缺记录', () => {
    const doc = { month: '2026-11', txs: { a: { date: '2026-11-01', amount: 1 }, b: { date: '2026-11-02', amount: 2 }, c: { note: '残缺' } }, deleted: { b: 9, gone: 9 } }
    expect(liveEntries(doc, 'txs')).toEqual([{ date: '2026-11-01', amount: 1, id: 'a' }])
    expect(liveEntries({ month: '2026-11' }, 'txs')).toEqual([])
  })
})

describe('editFields / nest', () => {
  it('没有 prev 是全部栏位，有 prev 只留改过的，都不含 id', () => {
    const item = { id: 'x', name: '新', note: '' }
    expect(editFields(item)).toEqual({ name: '新', note: '' })
    expect(editFields(item, { id: 'x', name: '旧', note: '' })).toEqual({ name: '新' })
    expect(editFields(item, item)).toEqual({})
  })
  it('栏位路径变成嵌套资料，路径清单对得上；DELETE 换成删除', () => {
    const { data, paths } = nest([{ path: ['month'], value: '2026-11' }, { path: ['txs', 't1', 'note'], value: '午餐' }, { path: ['deleted', 't1'], value: DELETE }], 'DEL')
    expect(data).toEqual({ month: '2026-11', txs: { t1: { note: '午餐' } }, deleted: { t1: 'DEL' } })
    expect(paths).toEqual([['month'], ['txs', 't1', 'note'], ['deleted', 't1']])
  })
})

describe('monthSave', () => {
  const tx = (p: object = {}) => ({ id: 't1', date: '2026-11-03', amount: 100, note: '', ...p })

  it('新的写整条', () => {
    expect(monthSave('txs', tx(), undefined, 1)).toEqual([
      { month: '2026-11', writes: [{ path: ['month'], value: '2026-11' }, { path: ['txs', 't1'], value: { date: '2026-11-03', amount: 100, note: '' } }] },
    ])
  })

  it('同月份改只写改过的栏位，拿掉的栏位删除，不碰删除记号', () => {
    const prev = { ...tx(), rate: 3 } as ReturnType<typeof tx> & { rate?: number }
    const w = monthSave('txs', tx({ amount: 250, date: '2026-11-20' }), prev, 1)
    expect(w).toEqual([
      {
        month: '2026-11',
        writes: [
          { path: ['txs', 't1', 'date'], value: '2026-11-20' },
          { path: ['txs', 't1', 'amount'], value: 250 },
          { path: ['txs', 't1', 'rate'], value: DELETE },
        ],
      },
    ])
  })

  it('没改什么就不写', () => {
    expect(monthSave('txs', tx(), tx(), 1)).toEqual([])
  })

  it('换月份：新月份写整条并清记号，旧月份拿掉内容并留记号', () => {
    const w = monthSave('txs', tx({ date: '2026-12-01' }), tx(), 42)
    expect(w).toEqual([
      {
        month: '2026-12',
        writes: [
          { path: ['month'], value: '2026-12' },
          { path: ['txs', 't1'], value: { date: '2026-12-01', amount: 100, note: '' } },
          { path: ['deleted', 't1'], value: DELETE },
        ],
      },
      { month: '2026-11', writes: [{ path: ['txs', 't1'], value: DELETE }, { path: ['deleted', 't1'], value: 42 }] },
    ])
  })
})
