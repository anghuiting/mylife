import { beforeEach, expect, it, vi } from 'vitest'
import type { Tx } from './types'

const batch = { set: vi.fn((..._args: unknown[]) => batch), update: vi.fn(), commit: vi.fn(() => Promise.resolve()) }
const setDoc = vi.fn(() => Promise.resolve())
const updateDoc = vi.fn(() => Promise.resolve())
vi.mock('./firebase', () => ({ auth: { currentUser: { uid: 'u' } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn((_c, id?: string) => ({ id: id ?? 'new' })),
  deleteField: vi.fn(() => 'DELETE'),
  FieldPath: class { constructor(...parts: string[]) { Object.assign(this, { parts }) } },
  setDoc,
  updateDoc,
  writeBatch: vi.fn(() => batch),
}))

const { saveTx } = await import('./store')

const tx = (p: Partial<Tx>): Tx => ({
  id: 't1', type: 'expense', amount: 1000, currency: 'MYR', original: null, rate: null, category: '餐饮',
  account: 'cash', toAccount: null, date: '2026-12-01', note: '', billId: null, createdAt: 1, ...p,
})

beforeEach(() => vi.clearAllMocks())

it('改日期跨月时，新月份写入和旧月份拿掉（留删除记号）一起保存（不会只成功一半）', () => {
  saveTx(tx({}), tx({ date: '2026-11-30' }))
  expect(batch.set).toHaveBeenCalledTimes(2)
  expect(batch.set.mock.calls[1][1]).toEqual({ txs: { t1: 'DELETE' }, deleted: { t1: expect.any(Number) } })
  expect(batch.commit).toHaveBeenCalledTimes(1)
  expect(setDoc).not.toHaveBeenCalled()
  expect(updateDoc).not.toHaveBeenCalled()
})

it('同月份改只写改过的栏位', () => {
  saveTx(tx({ note: '午餐' }), tx({}))
  expect(batch.set).toHaveBeenCalledTimes(1)
  expect(batch.set.mock.calls[0][1]).toEqual({ txs: { t1: { note: '午餐' } } })
  expect(batch.set.mock.calls[0][2]).toEqual({ mergeFields: [{ parts: ['txs', 't1', 'note'] }] })
})

it('没改什么就不写', () => {
  saveTx(tx({}), tx({}))
  expect(batch.commit).not.toHaveBeenCalled()
})
