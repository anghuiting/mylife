import { describe, expect, it } from 'vitest'
import { changes, DELETE, live, liveEntries, monthSave } from './sync'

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
  it('跳过有 deletedAt 的', () => {
    expect(live([{ id: 'a' }, { id: 'b', deletedAt: 5 }])).toEqual([{ id: 'a' }])
  })
  it('每月一份的跳过有删除记号的记录', () => {
    const doc = { month: '2026-11', txs: { a: { amount: 1 }, b: { amount: 2 } }, deleted: { b: 9, gone: 9 } }
    expect(liveEntries(doc, 'txs')).toEqual([{ amount: 1, id: 'a' }])
    expect(liveEntries({ month: '2026-11' }, 'txs')).toEqual([])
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
