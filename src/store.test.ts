import { beforeEach, expect, it, vi } from 'vitest'

const updateDoc = vi.fn(() => Promise.reject(new Error('连不上')))
vi.mock('./firebase', () => ({ auth: { currentUser: { uid: 'u' } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(() => ({})),
  updateDoc,
}))

const { deleteHabit } = await import('./store')

beforeEach(() => {
  globalThis.alert = vi.fn()
})

it('删除习惯只留删除记号（回收站），失败时会提示', async () => {
  deleteHabit('h')
  expect(updateDoc).toHaveBeenCalledWith({}, { deletedAt: expect.any(Number) })
  await vi.waitFor(() => expect(alert).toHaveBeenCalledWith('保存失败：连不上'))
})
