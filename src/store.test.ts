import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('./firebase', () => ({ auth: { currentUser: { uid: 'u' } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  deleteDoc: vi.fn(() => Promise.resolve()),
  getDocs: vi.fn(() => Promise.reject(new Error('连不上'))),
}))

const { deleteHabit } = await import('./store')

beforeEach(() => {
  globalThis.alert = vi.fn()
})

it('删除习惯失败时会提示', async () => {
  await deleteHabit('h')
  expect(alert).toHaveBeenCalledWith('保存失败：连不上')
})
